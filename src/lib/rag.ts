import type { SearchMatchResult } from '../types.ts';

export interface TextChunk {
  index: number;
  start: number;
  end: number;
  text: string;
}

export interface SearchableConversation {
  id: string;
  title: string;
  preview: string;
}

export interface SearchableMessage {
  id: string;
  conversationId: string;
  content: string;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'this', 'that', 'these', 'those', 'it', 'its', 'my', 'your', 'our',
  'what', 'which', 'who', 'whom', 'how', 'why', 'when', 'where', 'can', 'could', 'would',
  'should', 'will', 'about', 'into', 'over', 'after', 'before', 'please', 'tell', 'explain',
]);

export function tokenizeForSearch(text: string): string[] {
  const raw = text.toLowerCase().match(/[a-z0-9_]{2,}/g);
  if (!raw) return [];
  return raw.filter((tok) => !STOP_WORDS.has(tok));
}

export function chunkDocument(
  text: string,
  chunkChars = 1200,
  overlap = 180
): TextChunk[] {
  const cleaned = text.replace(/\r\n?/g, '\n');
  if (!cleaned.trim()) return [];
  if (cleaned.length <= chunkChars) {
    return [{ index: 0, start: 0, end: cleaned.length, text: cleaned }];
  }

  const chunks: TextChunk[] = [];
  const step = Math.max(200, chunkChars - overlap);
  let start = 0;
  let index = 0;

  while (start < cleaned.length) {
    let end = Math.min(cleaned.length, start + chunkChars);
    if (end < cleaned.length) {
      // Snap cleanly to a paragraph or sentence boundary when nearby
      const paragraphBreak = cleaned.lastIndexOf('\n\n', end);
      const lineBreak = cleaned.lastIndexOf('\n', end);
      const spaceBreak = cleaned.lastIndexOf(' ', end);
      if (paragraphBreak > start + chunkChars * 0.55) {
        end = paragraphBreak;
      } else if (lineBreak > start + chunkChars * 0.65) {
        end = lineBreak;
      } else if (spaceBreak > start + chunkChars * 0.75) {
        end = spaceBreak;
      }
    }

    const slice = cleaned.slice(start, end).trim();
    if (slice) {
      chunks.push({ index: index++, start, end, text: slice });
    }
    if (end >= cleaned.length) break;
    start = Math.max(start + step, end - overlap);
  }

  return chunks;
}

/**
 * Pure local BM25-inspired passage retriever.
 * Finds the most relevant excerpts from a long document for a given user query,
 * keeping results in original document order.
 */
export function retrieveRelevantPassages(
  text: string,
  query: string,
  maxChars = 4800
): { excerpt: string; usedRag: boolean; totalChunks: number; selectedChunks: number } {
  if (text.length <= maxChars) {
    return { excerpt: text, usedRag: false, totalChunks: 1, selectedChunks: 1 };
  }

  const chunks = chunkDocument(text, 1100, 160);
  if (chunks.length <= 1) {
    return { excerpt: text.slice(0, maxChars), usedRag: false, totalChunks: 1, selectedChunks: 1 };
  }

  const queryTerms = Array.from(new Set(tokenizeForSearch(query)));
  if (queryTerms.length === 0) {
    // No specific query terms: take opening + closing context so both ends are visible
    const headLen = Math.floor(maxChars * 0.75);
    const tailLen = Math.max(200, maxChars - headLen - 40);
    const excerpt = `${text.slice(0, headLen).trim()}\n\n[...middle omitted...]\n\n${text.slice(-tailLen).trim()}`;
    return { excerpt, usedRag: true, totalChunks: chunks.length, selectedChunks: 2 };
  }

  // Document frequencies for IDF weighting
  const termFreqsPerChunk = chunks.map((chunk) => {
    const map = new Map<string, number>();
    const tokens = tokenizeForSearch(chunk.text);
    for (const tok of tokens) {
      map.set(tok, (map.get(tok) ?? 0) + 1);
    }
    return { map, length: Math.max(1, tokens.length) };
  });

  const avgLen =
    termFreqsPerChunk.reduce((sum, item) => sum + item.length, 0) / Math.max(1, chunks.length);
  const k1 = 1.4;
  const b = 0.75;

  const docFreq = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const item of termFreqsPerChunk) {
      if (item.map.has(term)) count++;
    }
    docFreq.set(term, count);
  }

  const queryLower = query.toLowerCase().trim();
  const scored = chunks.map((chunk, i) => {
    const { map, length } = termFreqsPerChunk[i];
    let score = 0;
    for (const term of queryTerms) {
      const tf = map.get(term) ?? 0;
      if (tf === 0) continue;
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5));
      const norm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * length) / avgLen));
      score += idf * norm;
    }
    // Slight bonus for exact phrase matches
    if (queryLower.length >= 4 && chunk.text.toLowerCase().includes(queryLower)) {
      score += 2.5;
    }
    return { chunk, score };
  });

  const positive = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (positive.length === 0) {
    const headLen = Math.floor(maxChars * 0.75);
    const tailLen = Math.max(200, maxChars - headLen - 40);
    const excerpt = `${text.slice(0, headLen).trim()}\n\n[...middle omitted...]\n\n${text.slice(-tailLen).trim()}`;
    return { excerpt, usedRag: true, totalChunks: chunks.length, selectedChunks: 2 };
  }

  const picked: TextChunk[] = [];
  let totalLen = 0;
  for (const item of positive) {
    const cost = item.chunk.text.length + 24;
    if (picked.length > 0 && totalLen + cost > maxChars) continue;
    picked.push(item.chunk);
    totalLen += cost;
    if (totalLen >= maxChars * 0.92) break;
  }

  picked.sort((a, b) => a.index - b.index);
  const excerpt = picked
    .map((c) => `[Excerpt ${c.index + 1}/${chunks.length}]\n${c.text}`)
    .join('\n\n[...]\n\n');

  return {
    excerpt: excerpt.slice(0, maxChars + 200),
    usedRag: true,
    totalChunks: chunks.length,
    selectedChunks: picked.length,
  };
}

function buildSnippet(content: string, queryLower: string, maxLen = 96): string {
  const idx = content.toLowerCase().indexOf(queryLower);
  if (idx === -1) return content.replace(/\s+/g, ' ').trim().slice(0, maxLen);
  const start = Math.max(0, idx - 28);
  const end = Math.min(content.length, idx + queryLower.length + 52);
  const raw = content.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${raw}${end < content.length ? '…' : ''}`;
}

export function runFullTextSearch(
  query: string,
  conversations: SearchableConversation[],
  messages: SearchableMessage[]
): { matchingConversationIds: string[]; matchesByConversation: Record<string, SearchMatchResult> } {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { matchingConversationIds: conversations.map((c) => c.id), matchesByConversation: {} };
  }

  const matchedIds = new Set<string>();
  const matchesByConversation: Record<string, SearchMatchResult> = {};

  for (const conv of conversations) {
    if (conv.title.toLowerCase().includes(q) || conv.preview.toLowerCase().includes(q)) {
      matchedIds.add(conv.id);
    }
  }

  for (const msg of messages) {
    const contentLower = msg.content.toLowerCase();
    const firstIdx = contentLower.indexOf(q);
    if (firstIdx === -1) continue;

    matchedIds.add(msg.conversationId);

    // Count occurrences safely without RegExp escaping issues
    let count = 0;
    let pos = firstIdx;
    while (pos !== -1 && count < 50) {
      count++;
      pos = contentLower.indexOf(q, pos + q.length);
    }

    const existing = matchesByConversation[msg.conversationId];
    if (!existing) {
      matchesByConversation[msg.conversationId] = {
        conversationId: msg.conversationId,
        messageId: msg.id,
        snippet: buildSnippet(msg.content, q),
        matchCount: count,
      };
    } else {
      existing.matchCount += count;
    }
  }

  const ordered = conversations.filter((c) => matchedIds.has(c.id)).map((c) => c.id);
  return { matchingConversationIds: ordered, matchesByConversation };
}
