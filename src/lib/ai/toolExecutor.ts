import type { ChatAttachment, SearchMatchResult, ToolExecutionRecord, ToolName } from '../../types.ts';
import { formatBytesCompact } from '../fileAttachments.ts';
import {
  retrieveRelevantPassages,
  runFullTextSearch,
  type SearchableConversation,
  type SearchableMessage,
} from '../rag.ts';

export interface PlannedToolCall {
  tool: ToolName;
  args: Record<string, string | number | boolean>;
}

export interface ToolExecutionContext {
  attachments: ChatAttachment[];
  conversations: SearchableConversation[];
  messages: SearchableMessage[];
  searchConversationsFn?: (
    query: string,
    conversations: SearchableConversation[],
    messages: SearchableMessage[]
  ) => Promise<{
    matchingConversationIds: string[];
    matchesByConversation: Record<string, SearchMatchResult>;
  }>;
  ragSearchFn?: (
    docs: { id: string; text: string }[],
    query: string,
    maxChars: number
  ) => Promise<
    Record<string, { excerpt: string; usedRag: boolean; totalChunks: number; selectedChunks: number }>
  >;
}

const MAX_TOOL_OUTPUT_CHARS = 4200;

function makeToolId(tool: ToolName): string {
  return `tool_${tool}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function clipOutput(text: string, maxChars = MAX_TOOL_OUTPUT_CHARS): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n\n[...tool output truncated at ${maxChars.toLocaleString()} chars...]`;
}

/**
 * Pure, safe recursive-descent arithmetic evaluator (never uses eval or new Function).
 * Supports +, -, *, /, %, ^, parentheses, unary +/-, and common math helpers.
 */
export function evaluateMathExpression(raw: string): number {
  const expr = raw.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '').trim();
  if (!expr || expr.length > 200) {
    throw new Error('Expression is empty or too long.');
  }

  let pos = 0;

  const skipWhitespace = () => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos++;
  };

  const readNumber = (): number => {
    skipWhitespace();
    const start = pos;
    let seenDot = false;
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start || (pos === start + 1 && expr[start] === '.')) {
      throw new Error(`Expected number at position ${pos}.`);
    }
    // Scientific notation support (e.g. 1e5, 2.5e-3)
    if (pos < expr.length && (expr[pos] === 'e' || expr[pos] === 'E')) {
      const expStart = pos;
      pos++;
      if (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) pos++;
      const digitsStart = pos;
      while (pos < expr.length && expr[pos] >= '0' && expr[pos] <= '9') pos++;
      if (pos === digitsStart) {
        pos = expStart;
      }
    }
    const val = Number(expr.slice(start, pos));
    if (!Number.isFinite(val)) {
      throw new Error('Invalid number.');
    }
    return val;
  };

  const readIdentifier = (): string => {
    skipWhitespace();
    const start = pos;
    while (pos < expr.length && /[a-zA-Z_]/.test(expr[pos])) pos++;
    return expr.slice(start, pos).toLowerCase();
  };

  const parsePrimary = (): number => {
    skipWhitespace();
    if (pos >= expr.length) throw new Error('Unexpected end of expression.');
    const ch = expr[pos];

    if (ch === '(') {
      pos++;
      const val = parseExpression();
      skipWhitespace();
      if (expr[pos] !== ')') throw new Error('Missing closing parenthesis.');
      pos++;
      return val;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const ident = readIdentifier();
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;

      skipWhitespace();
      if (expr[pos] !== '(') {
        throw new Error(`Unknown identifier "${ident}".`);
      }
      pos++;
      const args: number[] = [];
      skipWhitespace();
      if (expr[pos] !== ')') {
        args.push(parseExpression());
        while (true) {
          skipWhitespace();
          if (expr[pos] === ',') {
            pos++;
            args.push(parseExpression());
          } else {
            break;
          }
        }
      }
      skipWhitespace();
      if (expr[pos] !== ')') throw new Error(`Missing closing parenthesis after ${ident}(...).`);
      pos++;

      switch (ident) {
        case 'sqrt':
          if (args.length !== 1 || args[0] < 0) throw new Error('sqrt expects one non-negative number.');
          return Math.sqrt(args[0]);
        case 'abs':
          if (args.length !== 1) throw new Error('abs expects one argument.');
          return Math.abs(args[0]);
        case 'round':
          if (args.length !== 1) throw new Error('round expects one argument.');
          return Math.round(args[0]);
        case 'floor':
          if (args.length !== 1) throw new Error('floor expects one argument.');
          return Math.floor(args[0]);
        case 'ceil':
          if (args.length !== 1) throw new Error('ceil expects one argument.');
          return Math.ceil(args[0]);
        case 'min':
          if (args.length === 0) throw new Error('min expects at least one argument.');
          return Math.min(...args);
        case 'max':
          if (args.length === 0) throw new Error('max expects at least one argument.');
          return Math.max(...args);
        default:
          throw new Error(`Unsupported function "${ident}".`);
      }
    }

    return readNumber();
  };

  const parseUnary = (): number => {
    skipWhitespace();
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWhitespace();
    if (expr[pos] === '^') {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWhitespace();
      const op = expr[pos];
      if (op === '*') {
        pos++;
        left *= parsePower();
      } else if (op === '/') {
        pos++;
        const denom = parsePower();
        if (denom === 0) throw new Error('Division by zero.');
        left /= denom;
      } else if (op === '%') {
        pos++;
        const mod = parsePower();
        if (mod === 0) throw new Error('Modulo by zero.');
        left %= mod;
      } else {
        break;
      }
    }
    return left;
  };

  const parseExpression = (): number => {
    let left = parseTerm();
    while (true) {
      skipWhitespace();
      const op = expr[pos];
      if (op === '+') {
        pos++;
        left += parseTerm();
      } else if (op === '-') {
        pos++;
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  };

  const result = parseExpression();
  skipWhitespace();
  if (pos < expr.length) {
    throw new Error(`Unexpected token "${expr.slice(pos)}".`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not finite.');
  }
  return result;
}

function extractPdfPageRange(text: string, startPage: number, endPage: number): string {
  const pageRegex = /\[Page\s+(\d+)\]\n([\s\S]*?)(?=\n\n\[Page\s+\d+\]\n|$)/g;
  const matched: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = pageRegex.exec(text)) !== null) {
    const pageNum = Number(m[1]);
    if (pageNum >= startPage && pageNum <= endPage) {
      matched.push(`[Page ${pageNum}]\n${m[2].trim()}`);
    }
  }
  return matched.join('\n\n');
}

function findMatchingAttachment(attachments: ChatAttachment[], ref: string): ChatAttachment | undefined {
  const docs = attachments.filter((a) => a.kind !== 'image');
  if (docs.length === 0) return undefined;
  const needle = ref.trim().toLowerCase();
  if (!needle) return docs[docs.length - 1];
  return (
    docs.find((a) => a.id.toLowerCase() === needle) ??
    docs.find((a) => a.name.toLowerCase() === needle) ??
    docs.find((a) => a.name.toLowerCase().includes(needle)) ??
    docs[docs.length - 1]
  );
}

/**
 * Executes a single local, zero-network tool call deterministically against real app state.
 */
export async function executeToolCall(
  call: PlannedToolCall,
  ctx: ToolExecutionContext
): Promise<ToolExecutionRecord> {
  const started = nowMs();
  const id = makeToolId(call.tool);
  const nonImageDocs = ctx.attachments.filter((a) => a.kind !== 'image');

  try {
    switch (call.tool) {
      case 'list_files': {
        if (ctx.attachments.length === 0) {
          return {
            id,
            tool: call.tool,
            args: call.args,
            status: 'ok',
            summary: 'No files attached in this conversation',
            output: 'No files or documents are attached in this conversation.',
            durationMs: Math.round(nowMs() - started),
          };
        }
        const lines = ctx.attachments.map((att, idx) => {
          const meta: string[] = [att.kind ?? 'text', formatBytesCompact(att.sizeBytes)];
          if (att.pageCount) meta.push(`${att.pageCount} pages`);
          if (att.kind !== 'image') meta.push(`${att.content.length.toLocaleString()} chars`);
          if (att.truncated) meta.push('truncated');
          return `${idx + 1}. ${att.name} (id: ${att.id}, ${meta.join(', ')})`;
        });
        return {
          id,
          tool: call.tool,
          args: call.args,
          status: 'ok',
          summary: `Listed ${ctx.attachments.length} attached file(s)`,
          output: lines.join('\n'),
          durationMs: Math.round(nowMs() - started),
        };
      }

      case 'read_file': {
        const ref = String(call.args.file ?? call.args.name ?? '');
        const att = findMatchingAttachment(ctx.attachments, ref);
        if (!att) {
          return {
            id,
            tool: call.tool,
            args: call.args,
            status: 'error',
            summary: 'No matching readable file found',
            output: `No readable text/document file matching "${ref || 'latest file'}" was found in this conversation.`,
            durationMs: Math.round(nowMs() - started),
          };
        }
        if (!att.content.trim()) {
          return {
            id,
            tool: call.tool,
            args: call.args,
            status: 'ok',
            summary: `${att.name} is empty`,
            output: `File "${att.name}" contains no extracted text.`,
            durationMs: Math.round(nowMs() - started),
          };
        }

        const rawPage = typeof call.args.page === 'number' ? Math.floor(call.args.page) : null;
        let page = rawPage !== null && rawPage >= 1 ? rawPage : null;
        if (rawPage === -1 && att.content.includes('[Page ')) {
          const allPages = Array.from(att.content.matchAll(/\[Page\s+(\d+)\]/g)).map((m) => Number(m[1]));
          if (allPages.length > 0) page = allPages[allPages.length - 1];
        }
        const endPage =
          typeof call.args.endPage === 'number' && page !== null && call.args.endPage >= page
            ? Math.floor(call.args.endPage)
            : page;

        if (page !== null && endPage !== null && att.content.includes('[Page ')) {
          const pageSlice = extractPdfPageRange(att.content, page, endPage);
          if (pageSlice) {
            const label = page === endPage ? `page ${page}` : `pages ${page}-${endPage}`;
            return {
              id,
              tool: call.tool,
              args: { ...call.args, file: att.name, page, endPage },
              status: 'ok',
              summary: `Read ${att.name} (${label})`,
              output: clipOutput(`File: ${att.name} (${label})\n\n${pageSlice}`),
              durationMs: Math.round(nowMs() - started),
            };
          }
        }

        const limit = Math.max(
          200,
          Math.min(MAX_TOOL_OUTPUT_CHARS, typeof call.args.limit === 'number' ? Math.floor(call.args.limit) : MAX_TOOL_OUTPUT_CHARS)
        );
        const offset =
          call.args.tail === true
            ? Math.max(0, att.content.length - limit)
            : Math.max(0, typeof call.args.offset === 'number' ? Math.floor(call.args.offset) : 0);
        const slice = att.content.slice(offset, offset + limit);
        const rangeNote =
          offset > 0 || att.content.length > offset + limit
            ? `chars ${offset + 1}-${Math.min(att.content.length, offset + limit)} of ${att.content.length.toLocaleString()}`
            : `${att.content.length.toLocaleString()} chars`;

        return {
          id,
          tool: call.tool,
          args: { ...call.args, file: att.name },
          status: 'ok',
          summary: `Read ${att.name} (${rangeNote})`,
          output: clipOutput(`File: ${att.name} (${rangeNote})\n\n${slice}`),
          durationMs: Math.round(nowMs() - started),
        };
      }

      case 'search_documents': {
        const query = String(call.args.query ?? '').trim();
        if (!query) {
          return {
            id,
            tool: call.tool,
            args: call.args,
            status: 'error',
            summary: 'Search query was empty',
            output: 'Provide a non-empty search query for search_documents.',
            durationMs: Math.round(nowMs() - started),
          };
        }
        if (nonImageDocs.length === 0) {
          return {
            id,
            tool: call.tool,
            args: call.args,
            status: 'ok',
            summary: 'No attached documents to search',
            output: 'There are no attached text or PDF documents in this conversation to search.',
            durationMs: Math.round(nowMs() - started),
          };
        }

        const perDocBudget = Math.max(900, Math.floor(MAX_TOOL_OUTPUT_CHARS / nonImageDocs.length));
        const ragResults = ctx.ragSearchFn
          ? await ctx.ragSearchFn(
              nonImageDocs.map((d) => ({ id: d.id, text: d.content })),
              query,
              perDocBudget
            )
          : Object.fromEntries(
              nonImageDocs.map((d) => [d.id, retrieveRelevantPassages(d.content, query, perDocBudget)])
            );

        const sections: string[] = [];
        for (const doc of nonImageDocs) {
          const hit = ragResults[doc.id];
          if (!hit || !hit.excerpt.trim()) continue;
          const pageNums = Array.from(hit.excerpt.matchAll(/\[Page\s+(\d+)\]/g)).map((m) => m[1]);
          const uniquePages = Array.from(new Set(pageNums));
          const metaParts = [hit.usedRag ? `${hit.selectedChunks}/${hit.totalChunks} chunks` : 'full excerpt'];
          if (uniquePages.length > 0) {
            metaParts.push(`page${uniquePages.length > 1 ? 's' : ''} ${uniquePages.slice(0, 6).join(', ')}`);
          }
          sections.push(`--- ${doc.name} (${metaParts.join(', ')}) ---\n${hit.excerpt.trim()}`);
        }

        return {
          id,
          tool: call.tool,
          args: { query },
          status: 'ok',
          summary: `Searched ${nonImageDocs.length} document(s) for "${query.slice(0, 48)}"`,
          output: clipOutput(
            sections.length > 0
              ? sections.join('\n\n')
              : `No matching passages found for "${query}".`
          ),
          durationMs: Math.round(nowMs() - started),
        };
      }

      case 'search_conversations': {
        const query = String(call.args.query ?? '').trim();
        if (!query) {
          return {
            id,
            tool: call.tool,
            args: call.args,
            status: 'error',
            summary: 'Chat search query was empty',
            output: 'Provide a non-empty query for search_conversations.',
            durationMs: Math.round(nowMs() - started),
          };
        }

        const res = ctx.searchConversationsFn
          ? await ctx.searchConversationsFn(query, ctx.conversations, ctx.messages)
          : runFullTextSearch(query, ctx.conversations, ctx.messages);

        if (res.matchingConversationIds.length === 0) {
          return {
            id,
            tool: call.tool,
            args: { query },
            status: 'ok',
            summary: `No past chats matched "${query.slice(0, 48)}"`,
            output: `No saved conversations matched "${query}".`,
            durationMs: Math.round(nowMs() - started),
          };
        }

        const titleById = new Map(ctx.conversations.map((c) => [c.id, c.title]));
        const lines = res.matchingConversationIds.slice(0, 8).map((convId, i) => {
          const match = res.matchesByConversation[convId];
          const title = titleById.get(convId) ?? convId;
          const snippet = match?.snippet?.trim() || '(title match)';
          return `${i + 1}. "${title}" — ${snippet}`;
        });

        return {
          id,
          tool: call.tool,
          args: { query },
          status: 'ok',
          summary: `Found ${res.matchingConversationIds.length} matching chat(s)`,
          output: clipOutput(lines.join('\n')),
          durationMs: Math.round(nowMs() - started),
        };
      }

      case 'calculate': {
        const expr = String(call.args.expression ?? '').trim();
        const value = evaluateMathExpression(expr);
        const formatted = Number.isInteger(value) ? String(value) : Number(value.toPrecision(12)).toString();
        return {
          id,
          tool: call.tool,
          args: { expression: expr },
          status: 'ok',
          summary: `Calculated ${expr} = ${formatted}`,
          output: `${expr} = ${formatted}`,
          durationMs: Math.round(nowMs() - started),
        };
      }

      default:
        return {
          id,
          tool: call.tool,
          args: call.args,
          status: 'error',
          summary: `Unsupported tool: ${String(call.tool)}`,
          output: `Tool "${String(call.tool)}" is not available locally.`,
          durationMs: Math.round(nowMs() - started),
        };
    }
  } catch (err) {
    return {
      id,
      tool: call.tool,
      args: call.args,
      status: 'error',
      summary: `${call.tool} failed`,
      output: err instanceof Error ? err.message : String(err),
      durationMs: Math.round(nowMs() - started),
    };
  }
}

function cleanExtractedQuery(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`“”]+|["'`“”?!.;:,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findReferencedDoc(text: string, docs: ChatAttachment[]): ChatAttachment | undefined {
  if (docs.length === 0) return undefined;
  const lower = text.toLowerCase();
  // Exact filename match first
  const byName = docs.find((d) => lower.includes(d.name.toLowerCase()));
  if (byName) return byName;
  // Stem match (without extension) for filenames >= 4 chars
  return docs.find((d) => {
    const stem = d.name.replace(/\.[^.]+$/, '').toLowerCase();
    if (stem.length < 4) return false;
    const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
  });
}

function normalizeNaturalMath(raw: string): string | null {
  let s = raw.trim().replace(/[?=]+$/g, '').trim();
  if (!s || s.length > 120) return null;

  // Avoid false positives on ISO dates, version numbers, or IP addresses
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) return null;
  if (/^\d+\.\d+\.\d+/.test(s)) return null;

  // Common natural phrasing rewrites
  s = s
    .replace(/\b(\d+(?:\.\d+)?)\s*%\s+of\s+(\d+(?:\.\d+)?)\b/gi, '(($1 / 100) * $2)')
    .replace(/\bsquare\s+root\s+of\s+(\d+(?:\.\d+)?)\b/gi, 'sqrt($1)')
    .replace(/\bdivided\s+by\b/gi, '/')
    .replace(/\bmultiplied\s+by\b/gi, '*')
    .replace(/\btimes\b/gi, '*')
    .replace(/\bplus\b/gi, '+')
    .replace(/\bminus\b/gi, '-')
    .replace(/\bmod(?:ulo)?\b/gi, '%')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-');

  // Must contain only safe arithmetic characters and at least one operator + digit
  const allowed = /^[0-9+\-*/%^().,\s]|sqrt|abs|round|floor|ceil|min|max|pi|e/i;
  const stripped = s.replace(/\b(?:sqrt|abs|round|floor|ceil|min|max|pi|e)\b/gi, '');
  if (!allowed.test(s) || /[^0-9+\-*/%^().,\s]/.test(stripped)) return null;
  if (!/\d/.test(stripped)) return null;
  if (!/[+\-*/%^]/.test(stripped) && !/\b(?:sqrt|abs|round|floor|ceil|min|max)\s*\(/i.test(s)) {
    return null;
  }

  return s.trim();
}

function pushUniqueCall(calls: PlannedToolCall[], next: PlannedToolCall): void {
  const sig = `${next.tool}:${JSON.stringify(next.args)}`;
  if (!calls.some((c) => `${c.tool}:${JSON.stringify(c.args)}` === sig)) {
    calls.push(next);
  }
}

/**
 * Parses explicit slash commands OR broad natural-language tool intents from the latest user message.
 * Keeps tool execution honest, accurate, and deterministic on local models without fragile JSON prompting.
 */
export function planToolCallsForTurn(
  userQuery: string,
  attachments: ChatAttachment[]
): PlannedToolCall[] {
  const trimmed = userQuery.trim();
  if (!trimmed) return [];

  const nonImageDocs = attachments.filter((a) => a.kind !== 'image');

  // 1. Explicit slash commands always execute deterministically
  if (/^\/list\b/i.test(trimmed)) {
    return [{ tool: 'list_files', args: {} }];
  }
  const readCmd = trimmed.match(/^\/read\s+(.+)$/i);
  if (readCmd) {
    const rest = readCmd[1].trim();
    const pageMatch = rest.match(/\s+p(?:age)?\s*(\d+)(?:\s*-\s*(\d+))?$/i);
    if (pageMatch) {
      const file = rest.slice(0, pageMatch.index).trim();
      const page = Number(pageMatch[1]);
      const endPage = pageMatch[2] ? Number(pageMatch[2]) : page;
      return [{ tool: 'read_file', args: { file, page, endPage } }];
    }
    return [{ tool: 'read_file', args: { file: rest } }];
  }
  const searchDocsCmd = trimmed.match(/^\/search\s+(.+)$/i);
  if (searchDocsCmd) {
    return [{ tool: 'search_documents', args: { query: cleanExtractedQuery(searchDocsCmd[1]) } }];
  }
  const searchChatsCmd = trimmed.match(/^\/search-chats\s+(.+)$/i);
  if (searchChatsCmd) {
    return [{ tool: 'search_conversations', args: { query: cleanExtractedQuery(searchChatsCmd[1]) } }];
  }
  const calcCmd = trimmed.match(/^\/calc\s+(.+)$/i);
  if (calcCmd) {
    return [{ tool: 'calculate', args: { expression: calcCmd[1].trim() } }];
  }

  const calls: PlannedToolCall[] = [];
  const lower = trimmed.toLowerCase();

  // 2. File listing intent (works even when 0 files are attached so the model answers honestly)
  if (
    /\b(?:what|which|list|show|display|count|how many)\s+(?:the\s+|my\s+|all\s+)?(?:attached\s+|uploaded\s+)?(?:files?|documents?|docs?|pdfs?|attachments?)\b/i.test(
      lower
    ) ||
    /\bwhat\s+(?:did|have)\s+i\s+(?:upload(?:ed)?|attach(?:ed)?)\b/i.test(lower)
  ) {
    pushUniqueCall(calls, { tool: 'list_files', args: {} });
  }

  // 3. Document reading & searching intents when readable files exist
  if (nonImageDocs.length > 0) {
    const referencedDoc = findReferencedDoc(trimmed, nonImageDocs);
    const targetDocName = referencedDoc?.name ?? nonImageDocs[nonImageDocs.length - 1].name;
    const hasReadVerb =
      /\b(?:read|open|show|view|display|print|quote|extract|summarize|give me|inspect|check|what(?:'s| is) (?:on|in))\b/i.test(
        lower
      );

    // 3a. Specific PDF page / range / first page / last page
    const pageRangeMatch = trimmed.match(/\b(?:pages?|pp?\.?)\s*(\d+)(?:\s*(?:-|to|through|and)\s*(\d+))?\b/i);
    if (pageRangeMatch && (hasReadVerb || /\bon\s+(?:pages?|pp?\.?)\s*\d+/i.test(lower))) {
      const page = Number(pageRangeMatch[1]);
      const endPage = pageRangeMatch[2] ? Number(pageRangeMatch[2]) : page;
      pushUniqueCall(calls, { tool: 'read_file', args: { file: targetDocName, page, endPage } });
    } else if (/\bfirst\s+page\b/i.test(lower) && hasReadVerb) {
      pushUniqueCall(calls, { tool: 'read_file', args: { file: targetDocName, page: 1, endPage: 1 } });
    } else if (/\b(?:last|final)\s+page\b/i.test(lower) && hasReadVerb) {
      pushUniqueCall(calls, { tool: 'read_file', args: { file: targetDocName, page: -1 } });
    } else if (/\b(?:end|bottom|conclusion|closing)\s+of\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf)\b/i.test(lower)) {
      pushUniqueCall(calls, { tool: 'read_file', args: { file: targetDocName, tail: true } });
    } else if (
      /\b(?:beginning|start|top|opening)\s+of\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf)\b/i.test(lower)
    ) {
      pushUniqueCall(calls, { tool: 'read_file', args: { file: targetDocName, offset: 0 } });
    } else if (
      // 3b. Direct document search with clean query extraction
      (() => {
        const patterns: RegExp[] = [
          /\b(?:where|which page|what page)\s+(?:does\s+(?:it|the\s+(?:file|doc|document|pdf)|this)\s+)?(?:mentions?|says?|talks? about|covers?|discuss(?:es)?|states?|lists?)\s+(.+)$/i,
          /\b(?:does|is)\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf)\s+(?:mentions?|contain|include|say anything about|talk about|have)\s+(.+)$/i,
          /\b(?:search|find|look up|locate|check)\s+(?:in\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf)\s+(?:for|about)|(?:the\s+|this\s+)?(?:file|doc|document|pdf)\s+(?:for|about))\s+(.+)$/i,
          /\b(?:search|find|look up)\s+(.+?)\s+in\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf)\b/i,
          /\b(?:any\s+)?(?:mentions?|references?)\s+(?:of|to)\s+(.+?)(?:\s+in\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf))?$/i,
          /\bwhat\s+does\s+(?:the\s+|this\s+)?(?:file|doc|document|pdf|it)\s+say\s+about\s+(.+)$/i,
        ];
        for (const rx of patterns) {
          const m = trimmed.match(rx);
          if (m?.[1]) {
            const q = cleanExtractedQuery(m[1]);
            if (q.length >= 2) {
              pushUniqueCall(calls, { tool: 'search_documents', args: { query: q } });
              return true;
            }
          }
        }
        return false;
      })()
    ) {
      // Matched targeted search_documents above
    } else if (
      (referencedDoc && hasReadVerb) ||
      /\b(?:read|open|extract(?:\s+the)?\s+text\s+(?:from|of)|show(?:\s+me)?\s+(?:the\s+)?(?:full\s+)?contents?\s+of|dump|print)\s+(?:the\s+|this\s+|that\s+)?(?:file|doc|document|pdf|attachment|it)\b/i.test(
        lower
      ) ||
      /^read\s+it\b/i.test(lower)
    ) {
      pushUniqueCall(calls, { tool: 'read_file', args: { file: targetDocName } });
    }
  }

  // 4. Past-conversation / chat history search intent
  const chatPatterns: RegExp[] = [
    /\b(?:search|find|look through|check)\s+(?:my\s+|all\s+)?(?:previous|past|other|older|saved)?\s*(?:chats?|conversations?|messages?|history)\s+(?:for|about)\s+(.+)$/i,
    /\b(?:did\s+we|have\s+we|did\s+i)\s+(?:ever\s+)?(?:talk|chat|speak|discuss|ask|mention)\s+(?:about\s+)?(.+?)(?:\s+(?:before|earlier|previously|in another chat))?$/i,
    /\b(?:remember\s+when\s+we|find\s+the\s+chat\s+where\s+we)\s+(?:talked|chatted|discussed|spoke)\s+(?:about\s+)?(.+)$/i,
    /\bwhat\s+did\s+(?:i|we)\s+say\s+(?:earlier|before|previously)\s+about\s+(.+)$/i,
  ];
  for (const rx of chatPatterns) {
    const m = trimmed.match(rx);
    if (m?.[1]) {
      const q = cleanExtractedQuery(m[1]).replace(/\s+(?:before|earlier|previously|in another chat)$/i, '').trim();
      if (q.length >= 2) {
        pushUniqueCall(calls, { tool: 'search_conversations', args: { query: q } });
        break;
      }
    }
  }

  // 5. Safe deterministic math intent (explicit verbs, percentages, word ops, or bare math expressions)
  const calcPrefixMatch = trimmed.match(
    /^(?:calculate|compute|evaluate|solve|simplify|how\s+much\s+is|what(?:'s| is))\s+(.+?)\s*\??$/i
  );
  const candidateMath = calcPrefixMatch?.[1] ?? trimmed;
  const normalizedExpr = normalizeNaturalMath(candidateMath);
  if (normalizedExpr) {
    try {
      evaluateMathExpression(normalizedExpr);
      pushUniqueCall(calls, { tool: 'calculate', args: { expression: normalizedExpr } });
    } catch {
      // Invalid arithmetic expression; let the model handle it naturally.
    }
  }

  return calls.slice(0, 3);
}

/**
 * Safely parses optional <tool_call>{...}</tool_call> blocks emitted by local models.
 */
export function parseModelToolCalls(text: string): PlannedToolCall[] {
  const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  const validTools = new Set<ToolName>([
    'list_files',
    'read_file',
    'search_documents',
    'search_conversations',
    'calculate',
  ]);
  const out: PlannedToolCall[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1]) as { tool?: unknown; name?: unknown; args?: unknown; arguments?: unknown };
      const toolName = (parsed.tool ?? parsed.name) as ToolName;
      if (!validTools.has(toolName)) continue;
      const rawArgs = (parsed.args ?? parsed.arguments ?? {}) as Record<string, unknown>;
      const args: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(rawArgs)) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          args[k] = v;
        }
      }
      out.push({ tool: toolName, args });
      if (out.length >= 3) break;
    } catch {
      // Ignore malformed tool JSON safely
    }
  }
  return out;
}

/**
 * Formats executed tool records into Layer 4 (Tool Execution Results),
 * kept strictly separate from System Prompt, Conversation History, and Document Context.
 */
export function formatToolContextLayer(records: ToolExecutionRecord[]): string {
  if (!records || records.length === 0) return '';
  const blocks = records.map((rec, i) => {
    const statusLabel = rec.status === 'ok' ? 'OK' : 'ERROR';
    return `[Tool #${i + 1}: ${rec.tool} | ${statusLabel} | ${rec.summary}]\n${rec.output}`;
  });
  return [
    '[TOOL EXECUTION RESULTS — deterministic local tool outputs; rely on these exact values]',
    ...blocks,
    '[/TOOL EXECUTION RESULTS]',
  ].join('\n\n');
}
