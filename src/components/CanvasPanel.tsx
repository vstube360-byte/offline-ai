import { memo, useDeferredValue, useMemo, useState } from 'react';
import type { CanvasDocument } from '../types.ts';
import { getCodeFileMeta } from '../lib/codeDownload.ts';
import { downloadFile } from '../lib/storage.ts';
import { CheckIcon, CloseIcon, CopyIcon, EyeIcon, MenuIcon } from './Icons.tsx';

interface CanvasPanelProps {
  doc: CanvasDocument | null;
  onChange: (next: CanvasDocument) => void;
  onClose: () => void;
  onSendToChat: (prompt: string) => void;
  onToast: (message: string) => void;
}

export function isPreviewableLanguage(lang: string): boolean {
  const norm = lang.trim().toLowerCase();
  return (
    norm === 'html' ||
    norm === 'htm' ||
    norm === 'svg' ||
    norm === 'markdown' ||
    norm === 'md'
  );
}

function buildPreviewSrcDoc(language: string, content: string): string {
  const norm = language.trim().toLowerCase();
  if (norm === 'svg') {
    return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#111;color:#eee;font-family:system-ui,sans-serif;}svg{max-width:100%;max-height:100%;}</style></head><body>${content}</body></html>`;
  }
  if (norm === 'markdown' || norm === 'md') {
    const escaped = content
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const html = escaped
      .replace(/^### (.*)$/gm, '<h3>$1</h3>')
      .replace(/^## (.*)$/gm, '<h2>$1</h2>')
      .replace(/^# (.*)$/gm, '<h1>$1</h1>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n{2,}/g, '</p><p>')
      .replace(/\n/g, '<br>');
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:20px;background:#141416;color:#ededed;font-family:-apple-system,BlinkMacSystemFont,sans-serif;line-height:1.6;}code{background:#232326;padding:2px 5px;border-radius:4px;font-family:ui-monospace,monospace;font-size:0.9em;}h1,h2,h3{margin-top:1.2em;}</style></head><body><p>${html}</p></body></html>`;
  }
  // HTML document or fragment
  if (/<html[\s>]/i.test(content) || /<!doctype/i.test(content)) {
    return content;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:16px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;}</style></head><body>${content}</body></html>`;
}

export const CanvasPanel = memo(function CanvasPanel({
  doc,
  onChange,
  onClose,
  onSendToChat,
  onToast,
}: CanvasPanelProps) {
  const [copied, setCopied] = useState(false);
  // Defer live iframe reloads so typing in the Canvas editor stays instant even on iPads
  const deferredContent = useDeferredValue(doc?.content ?? '');
  const canPreview = doc ? isPreviewableLanguage(doc.language) : false;

  const srcDoc = useMemo(() => {
    if (!doc || !canPreview || doc.mode !== 'preview') return '';
    return buildPreviewSrcDoc(doc.language, deferredContent);
  }, [doc, canPreview, deferredContent]);

  if (!doc) return null;

  const fileMeta = getCodeFileMeta(doc.language || 'txt', doc.content);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onToast('Unable to copy canvas content');
    }
  };

  const handleDownload = () => {
    try {
      downloadFile(doc.title || fileMeta.filename, doc.content, fileMeta.mimeType);
      onToast(`Downloaded ${doc.title || fileMeta.filename}`);
    } catch {
      onToast('Unable to download file');
    }
  };

  const handleAskRevise = () => {
    const lang = doc.language || 'text';
    onSendToChat(
      `Here is my updated version of "${doc.title}":\n\`\`\`${lang}\n${doc.content}\n\`\`\`\nPlease review it and suggest improvements.`
    );
  };

  return (
    <aside className="canvas-panel" aria-label="Canvas editor and live preview">
      <div className="canvas-header">
        <div className="canvas-title-group">
          <input
            type="text"
            className="canvas-title-input"
            value={doc.title}
            aria-label="Canvas document title"
            onChange={(e) => onChange({ ...doc, title: e.target.value })}
          />
          <span className="canvas-lang-label">{doc.language || 'text'}</span>
        </div>

        <div className="canvas-actions">
          {canPreview && (
            <div className="segmented-control" role="group" aria-label="Canvas mode">
              <button
                type="button"
                className={`segmented-btn${doc.mode === 'edit' ? ' active' : ''}`}
                onClick={() => onChange({ ...doc, mode: 'edit' })}
              >
                Edit
              </button>
              <button
                type="button"
                className={`segmented-btn${doc.mode === 'preview' ? ' active' : ''}`}
                onClick={() => onChange({ ...doc, mode: 'preview' })}
              >
                <EyeIcon />
              </button>
            </div>
          )}

          <button
            type="button"
            className="icon-btn"
            aria-label="Copy canvas content"
            title="Copy"
            onClick={() => void handleCopy()}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Download canvas content"
            title="Download"
            onClick={handleDownload}
          >
            <MenuIcon name="download" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close canvas"
            title="Close canvas"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
      </div>

      <div className="canvas-body">
        {doc.mode === 'preview' && canPreview ? (
          <iframe
            title={`Preview: ${doc.title}`}
            className="canvas-preview-frame"
            sandbox="allow-scripts"
            srcDoc={srcDoc}
          />
        ) : (
          <textarea
            className="canvas-editor"
            value={doc.content}
            spellCheck={false}
            aria-label="Canvas editor"
            onChange={(e) => onChange({ ...doc, content: e.target.value })}
          />
        )}
      </div>

      <div className="canvas-footer">
        <span className="setting-desc">
          {doc.mode === 'preview'
            ? 'Sandboxed offline preview (no access to app storage).'
            : `${doc.content.length.toLocaleString()} chars`}
        </span>
        <button type="button" className="btn-secondary" onClick={handleAskRevise}>
          Ask OAi to revise
        </button>
      </div>
    </aside>
  );
});
