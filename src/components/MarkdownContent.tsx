import { memo, useState, type ReactNode } from 'react';
import { getCodeFileMeta } from '../lib/codeDownload.ts';
import { downloadFile } from '../lib/storage.ts';
import { tokenizeCode } from '../lib/syntax.ts';
import { isPreviewableLanguage } from './CanvasPanel.tsx';
import { CheckIcon, CopyIcon, EyeIcon, LayoutPanelIcon, MenuIcon } from './Icons.tsx';

interface CodeBlockProps {
  language: string;
  code: string;
  syntaxHighlighting: boolean;
  onToast: (message: string) => void;
  onOpenCanvas?: (title: string, language: string, code: string, mode: 'edit' | 'preview') => void;
}

const CodeBlock = memo(function CodeBlock({
  language,
  code,
  syntaxHighlighting,
  onToast,
  onOpenCanvas,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onToast('Unable to copy code');
    }
  };

  const displayLang = language || 'text';
  const fileMeta = getCodeFileMeta(language, code);
  const canPreview = isPreviewableLanguage(displayLang);

  const handleDownload = () => {
    try {
      downloadFile(fileMeta.filename, code, fileMeta.mimeType);
      onToast(`Downloaded ${fileMeta.filename}`);
    } catch {
      onToast('Unable to download code');
    }
  };

  const tokens = syntaxHighlighting ? tokenizeCode(code, displayLang.toLowerCase()) : null;

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span className="code-block-lang">{displayLang}</span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          {onOpenCanvas && canPreview && (
            <button
              type="button"
              className="code-copy-btn"
              title="Live preview in side panel"
              onClick={() => onOpenCanvas(fileMeta.filename, displayLang, code, 'preview')}
            >
              <EyeIcon />
              <span>Preview</span>
            </button>
          )}
          {onOpenCanvas && (
            <button
              type="button"
              className="code-copy-btn"
              title="Open in Canvas editor"
              onClick={() => onOpenCanvas(fileMeta.filename, displayLang, code, 'edit')}
            >
              <LayoutPanelIcon />
              <span>Canvas</span>
            </button>
          )}
          <button
            type="button"
            className="code-copy-btn"
            aria-label={`Download as ${fileMeta.filename}`}
            title={`Download as ${fileMeta.filename}`}
            onClick={handleDownload}
          >
            <MenuIcon name="download" />
            <span>Download</span>
          </button>
          <button type="button" className="code-copy-btn" onClick={handleCopy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre>
        <code>
          {tokens
            ? tokens.map((tok, idx) =>
                tok.type === 'plain' ? (
                  <span key={idx}>{tok.value}</span>
                ) : (
                  <span key={idx} className={`tok-${tok.type}`}>
                    {tok.value}
                  </span>
                )
              )
            : code}
        </code>
      </pre>
    </div>
  );
});

function isSafeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\))/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`${keyPrefix}-b-${partIdx++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`${keyPrefix}-c-${partIdx++}`} className="inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={`${keyPrefix}-i-${partIdx++}`}>{token.slice(1, -1)}</em>);
    } else if (match[2] && match[3]) {
      const href = match[3].trim();
      if (isSafeUrl(href)) {
        nodes.push(
          <a key={`${keyPrefix}-a-${partIdx++}`} href={href} target="_blank" rel="noopener noreferrer">
            {match[2]}
          </a>
        );
      } else {
        nodes.push(match[2]);
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface MarkdownContentProps {
  content: string;
  markdownEnabled: boolean;
  syntaxHighlighting: boolean;
  onToast: (message: string) => void;
  onOpenCanvas?: (title: string, language: string, code: string, mode: 'edit' | 'preview') => void;
}

export const MarkdownContent = memo(function MarkdownContent({
  content,
  markdownEnabled,
  syntaxHighlighting,
  onToast,
  onOpenCanvas,
}: MarkdownContentProps) {
  if (!markdownEnabled) {
    return <p style={{ whiteSpace: 'pre-wrap' }}>{content}</p>;
  }

  const segments = splitThinkingBlocks(content);
  if (segments.length === 1 && segments[0].type === 'text') {
    return <>{renderMarkdownBlocks(segments[0].content, syntaxHighlighting, onToast, onOpenCanvas)}</>;
  }

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type === 'think') {
          const trimmed = seg.content.trim();
          return (
            <details key={`think-${idx}`} className="thinking-block" open={!seg.closed}>
              <summary className="thinking-summary">
                {seg.closed ? 'Reasoning' : 'Thinking…'}
              </summary>
              <div className="thinking-content">
                {trimmed || '…'}
              </div>
            </details>
          );
        }
        return (
          <div key={`txt-${idx}`}>
            {renderMarkdownBlocks(seg.content, syntaxHighlighting, onToast, onOpenCanvas, `s${idx}-`)}
          </div>
        );
      })}
    </>
  );
});

interface ThinkSegment {
  type: 'think' | 'text';
  content: string;
  closed?: boolean;
}

function splitThinkingBlocks(raw: string): ThinkSegment[] {
  const segments: ThinkSegment[] = [];
  let cursor = 0;

  while (cursor < raw.length) {
    const start = raw.indexOf('<think>', cursor);
    if (start === -1) {
      const rest = raw.slice(cursor);
      if (rest) segments.push({ type: 'text', content: rest });
      break;
    }
    if (start > cursor) {
      segments.push({ type: 'text', content: raw.slice(cursor, start) });
    }
    const contentStart = start + '<think>'.length;
    const end = raw.indexOf('</think>', contentStart);
    if (end === -1) {
      segments.push({ type: 'think', content: raw.slice(contentStart), closed: false });
      break;
    }
    segments.push({ type: 'think', content: raw.slice(contentStart, end), closed: true });
    cursor = end + '</think>'.length;
  }

  return segments;
}

function renderMarkdownBlocks(
  content: string,
  syntaxHighlighting: boolean,
  onToast: (message: string) => void,
  onOpenCanvas?: (title: string, language: string, code: string, mode: 'edit' | 'preview') => void,
  keyPrefix = ''
): ReactNode[] {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block (supports 3, 4, or more backticks so nested markdown blocks never split early)
    const fenceMatch = line.match(/^(`{3,})([\w-]*)\s*$/);
    if (fenceMatch) {
      const fenceLen = fenceMatch[1].length;
      const closePattern = new RegExp(`^\`{${fenceLen},}\\s*$`);
      const language = fenceMatch[2] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !closePattern.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <CodeBlock
          key={`${keyPrefix}code-${blockKey++}`}
          language={language}
          code={codeLines.join('\n')}
          syntaxHighlighting={syntaxHighlighting}
          onToast={onToast}
          onOpenCanvas={onOpenCanvas}
        />
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(\s*[-*_]\s*){3,}$/.test(line)) {
      blocks.push(<hr key={`hr-${blockKey++}`} />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const children = renderInline(headingMatch[2], `h-${blockKey}`);
      if (level === 1) blocks.push(<h1 key={`h1-${blockKey++}`}>{children}</h1>);
      else if (level === 2) blocks.push(<h2 key={`h2-${blockKey++}`}>{children}</h2>);
      else if (level === 3) blocks.push(<h3 key={`h3-${blockKey++}`}>{children}</h3>);
      else blocks.push(<h4 key={`h4-${blockKey++}`}>{children}</h4>);
      i++;
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote key={`bq-${blockKey++}`}>
          {quoteLines.map((ql, idx) => (
            <p key={idx}>{renderInline(ql, `bq-${blockKey}-${idx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Markdown table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseRow(lines[i]));
        i++;
      }

      blocks.push(
        <div key={`tbl-${blockKey++}`} className="md-table-wrap">
          <table>
            <thead>
              <tr>
                {headers.map((head, hIdx) => (
                  <th key={hIdx}>{renderInline(head, `th-${blockKey}-${hIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{renderInline(cell, `td-${blockKey}-${rIdx}-${cIdx}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${blockKey}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${blockKey}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].match(/^```/) &&
      !lines[i].match(/^#{1,4}\s+/) &&
      !lines[i].trimStart().startsWith('>') &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^(\s*[-*_]\s*){3,}$/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`p-${blockKey++}`}>{renderInline(paraLines.join(' '), `p-${blockKey}`)}</p>
    );
  }

  return blocks;
}
