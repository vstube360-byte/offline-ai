import { memo, useCallback, useState } from 'react';
import type { ChatMessage, MessageFeedback } from '../types.ts';
import { formatBytesCompact } from '../lib/fileAttachments.ts';
import { formatTimestamp } from '../lib/storage.ts';
import {
  BrandLogoIcon,
  CheckIcon,
  ComposeIcon,
  CopyIcon,
  PaperclipIcon,
  RefreshIcon,
  ThumbDownIcon,
  ThumbUpIcon,
} from './Icons.tsx';
import { MarkdownContent } from './MarkdownContent.tsx';

interface MessageListProps {
  messages: ChatMessage[];
  showTimestamps: boolean;
  markdownRendering: boolean;
  syntaxHighlighting: boolean;
  maxNewTokens: number;
  isGenerating: boolean;
  onCopyMessage: (content: string) => Promise<boolean>;
  onEditUserMessage: (userMessageId: string, newContent: string) => void;
  onContinue: (assistantMessageId: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onFeedback: (assistantMessageId: string, feedback: MessageFeedback) => void;
  onToast: (message: string) => void;
}

interface MessageRowProps {
  msg: ChatMessage;
  showTimestamps: boolean;
  markdownRendering: boolean;
  syntaxHighlighting: boolean;
  maxNewTokens: number;
  isGenerating: boolean;
  onCopyMessage: (content: string) => Promise<boolean>;
  onEditUserMessage: (userMessageId: string, newContent: string) => void;
  onContinue: (assistantMessageId: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onFeedback: (assistantMessageId: string, feedback: MessageFeedback) => void;
  onToast: (message: string) => void;
}

const MessageRow = memo(function MessageRow({
  msg,
  showTimestamps,
  markdownRendering,
  syntaxHighlighting,
  maxNewTokens,
  isGenerating,
  onCopyMessage,
  onEditUserMessage,
  onContinue,
  onRegenerate,
  onRetry,
  onFeedback,
  onToast,
}: MessageRowProps) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [expandedAttachmentId, setExpandedAttachmentId] = useState<string | null>(null);

  const handleCopy = useCallback(async () => {
    const ok = await onCopyMessage(msg.content);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  }, [msg.content, onCopyMessage]);

  const startEdit = () => {
    setIsEditing(true);
    setEditDraft(msg.content);
  };

  const commitEdit = () => {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    onEditUserMessage(msg.id, trimmed);
    setIsEditing(false);
    setEditDraft('');
  };

  if (msg.role === 'user') {
    const expandedAtt = msg.attachments?.find((a) => a.id === expandedAttachmentId) ?? null;
    return (
      <article className="message-row user">
        {isEditing ? (
          <div className="user-bubble" style={{ width: '100%', maxWidth: '82%' }}>
            <textarea
              className="composer-textarea"
              rows={3}
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              aria-label="Edit message"
              autoFocus
            />
            <div className="confirm-actions" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setIsEditing(false);
                  setEditDraft('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isGenerating || !editDraft.trim()}
                onClick={commitEdit}
              >
                Save &amp; Regenerate
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="user-bubble">
              {msg.attachments && msg.attachments.length > 0 && (
                <>
                  <div className="message-attachments" aria-label="Attached files">
                    {msg.attachments.map((att) => {
                      const isExpanded = expandedAttachmentId === att.id;
                      const isImage = att.kind === 'image' && Boolean(att.dataUrl);
                      return (
                        <button
                          key={att.id}
                          type="button"
                          className="attachment-chip attachment-chip-btn"
                          aria-expanded={isExpanded}
                          title={
                            isImage
                              ? isExpanded
                                ? 'Hide enlarged image'
                                : 'View enlarged image'
                              : isExpanded
                                ? 'Hide file preview'
                                : 'Preview attached file'
                          }
                          onClick={() => setExpandedAttachmentId(isExpanded ? null : att.id)}
                        >
                          {isImage ? (
                            <img
                              src={att.dataUrl}
                              alt={att.name}
                              className="attachment-thumb"
                            />
                          ) : (
                            <span className="attachment-chip-icon" aria-hidden="true">
                              <PaperclipIcon />
                            </span>
                          )}
                          <span className="attachment-chip-name">{att.name}</span>
                          <span className="attachment-chip-meta">
                            {formatBytesCompact(att.sizeBytes)}
                            {att.truncated ? (isImage ? ' · resized' : ' · truncated') : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {expandedAtt &&
                    (expandedAtt.kind === 'image' && expandedAtt.dataUrl ? (
                      <div className="attachment-image-preview-wrap">
                        <img
                          src={expandedAtt.dataUrl}
                          alt={expandedAtt.name}
                          className="attachment-image-preview"
                        />
                      </div>
                    ) : (
                      <pre className="attachment-preview">{expandedAtt.content}</pre>
                    ))}
                </>
              )}
              {msg.content}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {showTimestamps && (
                <span className="message-timestamp">{formatTimestamp(msg.createdAt)}</span>
              )}
              {!isGenerating && (
                <button
                  type="button"
                  className="msg-action-btn"
                  aria-label="Edit message"
                  title="Edit message"
                  onClick={startEdit}
                >
                  <ComposeIcon />
                </button>
              )}
            </div>
          </>
        )}
      </article>
    );
  }

  const isStreamingEmpty = msg.status === 'streaming' && !msg.content;
  const metricsParts: string[] = [];
  if (msg.metrics?.timeToFirstTokenMs) {
    metricsParts.push(`TTFT ${(msg.metrics.timeToFirstTokenMs / 1000).toFixed(2)}s`);
  }
  if (msg.metrics?.tokensPerSecond && msg.metrics.tokensPerSecond > 0) {
    metricsParts.push(`${msg.metrics.tokensPerSecond} tok/s`);
  }
  if (msg.metrics?.outputTokens && msg.metrics.outputTokens > 0) {
    metricsParts.push(`${msg.metrics.outputTokens} tok`);
  }

  const outputTokens = msg.metrics?.outputTokens ?? 0;
  const hitLengthLimit =
    msg.status === 'complete' &&
    (msg.metrics?.finishReason === 'length' ||
      (!msg.metrics?.finishReason && outputTokens > 0 && outputTokens >= maxNewTokens));

  return (
    <article className="message-row assistant">
      <div className="assistant-header">
        <span className="assistant-avatar" aria-hidden="true">
          <BrandLogoIcon />
        </span>
        <span className="assistant-label">
          {msg.modelId ? `OAi · ${msg.modelId}` : 'OAi'}
        </span>
        {showTimestamps && (
          <span className="message-timestamp">{formatTimestamp(msg.createdAt)}</span>
        )}
        {metricsParts.length > 0 && msg.status !== 'streaming' && (
          <span className="message-timestamp">· {metricsParts.join(' · ')}</span>
        )}
      </div>

      {isStreamingEmpty ? (
        <div className="typing-indicator" aria-label="Generating response">
          <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="typing-dot" />
        </div>
      ) : msg.status === 'error' ? (
        <div className="message-error-box">
          <span>
            {msg.errorMessage || 'Local generation failed. Check the active model and retry.'}
          </span>
          <button
            type="button"
            className="message-error-retry"
            disabled={isGenerating}
            onClick={() => onRetry(msg.id)}
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="assistant-content">
          <MarkdownContent
            content={msg.content}
            markdownEnabled={markdownRendering}
            syntaxHighlighting={syntaxHighlighting}
            onToast={onToast}
          />
          {msg.status === 'stopped' ? (
            <div className="message-status-note">
              <span>Generation stopped</span>
              {msg.content.trim().length > 0 && (
                <button
                  type="button"
                  className="message-error-retry"
                  disabled={isGenerating}
                  onClick={() => onContinue(msg.id)}
                >
                  Continue
                </button>
              )}
            </div>
          ) : hitLengthLimit ? (
            <div className="message-status-note">
              <span>
                Reached max length{outputTokens > 0 ? ` (${outputTokens} tok)` : ''}. Raise Max new tokens in Settings or continue.
              </span>
              <button
                type="button"
                className="message-error-retry"
                disabled={isGenerating}
                onClick={() => onContinue(msg.id)}
              >
                Continue
              </button>
            </div>
          ) : null}
        </div>
      )}

      {msg.status !== 'streaming' && msg.status !== 'error' && (
        <div className="message-actions">
          <button
            type="button"
            className="msg-action-btn"
            aria-label="Copy response"
            title="Copy"
            onClick={handleCopy}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </button>
          <button
            type="button"
            className="msg-action-btn"
            aria-label="Regenerate response"
            title="Regenerate"
            disabled={isGenerating}
            onClick={() => onRegenerate(msg.id)}
          >
            <RefreshIcon />
          </button>
          <button
            type="button"
            className={`msg-action-btn${msg.feedback === 'up' ? ' active-feedback' : ''}`}
            aria-label="Good response"
            aria-pressed={msg.feedback === 'up'}
            title="Good response"
            onClick={() => onFeedback(msg.id, msg.feedback === 'up' ? null : 'up')}
          >
            <ThumbUpIcon />
          </button>
          <button
            type="button"
            className={`msg-action-btn${msg.feedback === 'down' ? ' active-feedback' : ''}`}
            aria-label="Poor response"
            aria-pressed={msg.feedback === 'down'}
            title="Poor response"
            onClick={() => onFeedback(msg.id, msg.feedback === 'down' ? null : 'down')}
          >
            <ThumbDownIcon />
          </button>
        </div>
      )}
    </article>
  );
});

export const MessageList = memo(function MessageList({
  messages,
  showTimestamps,
  markdownRendering,
  syntaxHighlighting,
  maxNewTokens,
  isGenerating,
  onCopyMessage,
  onEditUserMessage,
  onContinue,
  onRegenerate,
  onRetry,
  onFeedback,
  onToast,
}: MessageListProps) {
  return (
    <section id="messageList" className="message-list" aria-label="Messages" aria-live="polite">
      {messages.map((msg) => (
        <MessageRow
          key={msg.id}
          msg={msg}
          showTimestamps={showTimestamps}
          markdownRendering={markdownRendering}
          syntaxHighlighting={syntaxHighlighting}
          maxNewTokens={maxNewTokens}
          isGenerating={isGenerating}
          onCopyMessage={onCopyMessage}
          onEditUserMessage={onEditUserMessage}
          onContinue={onContinue}
          onRegenerate={onRegenerate}
          onRetry={onRetry}
          onFeedback={onFeedback}
          onToast={onToast}
        />
      ))}
    </section>
  );
});
