import { useState } from 'react';
import type { AppSettings, ChatMessage, MessageFeedback } from '../types.ts';
import { formatTimestamp } from '../lib/storage.ts';
import {
  BrandLogoIcon,
  CheckIcon,
  ComposeIcon,
  CopyIcon,
  RefreshIcon,
  ThumbDownIcon,
  ThumbUpIcon,
} from './Icons.tsx';
import { MarkdownContent } from './MarkdownContent.tsx';

interface MessageListProps {
  messages: ChatMessage[];
  settings: AppSettings;
  isGenerating: boolean;
  onCopyMessage: (content: string) => Promise<boolean>;
  onEditUserMessage: (userMessageId: string, newContent: string) => void;
  onContinue: (assistantMessageId: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onFeedback: (assistantMessageId: string, feedback: MessageFeedback) => void;
  onToast: (message: string) => void;
}

export function MessageList({
  messages,
  settings,
  isGenerating,
  onCopyMessage,
  onEditUserMessage,
  onContinue,
  onRegenerate,
  onRetry,
  onFeedback,
  onToast,
}: MessageListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const handleCopy = async (msg: ChatMessage) => {
    const ok = await onCopyMessage(msg.content);
    if (ok) {
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    }
  };

  const startEdit = (msg: ChatMessage) => {
    setEditingId(msg.id);
    setEditDraft(msg.content);
  };

  const commitEdit = () => {
    if (!editingId) return;
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    onEditUserMessage(editingId, trimmed);
    setEditingId(null);
    setEditDraft('');
  };

  return (
    <section id="messageList" className="message-list" aria-label="Messages" aria-live="polite">
      {messages.map((msg) => {
        if (msg.role === 'user') {
          const isEditing = editingId === msg.id;
          return (
            <article key={msg.id} className="message-row user">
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
                        setEditingId(null);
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
                  <div className="user-bubble">{msg.content}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {settings.showTimestamps && (
                      <span className="message-timestamp">{formatTimestamp(msg.createdAt)}</span>
                    )}
                    {!isGenerating && (
                      <button
                        type="button"
                        className="msg-action-btn"
                        aria-label="Edit message"
                        title="Edit message"
                        onClick={() => startEdit(msg)}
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

        return (
          <article key={msg.id} className="message-row assistant">
            <div className="assistant-header">
              <span className="assistant-avatar" aria-hidden="true">
                <BrandLogoIcon />
              </span>
              <span className="assistant-label">
                {msg.modelId ? msg.modelId : 'LocalMind'}
              </span>
              {settings.showTimestamps && (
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
                  markdownEnabled={settings.markdownRendering}
                  syntaxHighlighting={settings.syntaxHighlighting}
                  onToast={onToast}
                />
                {(() => {
                  const outputTokens = msg.metrics?.outputTokens ?? 0;
                  const hitLengthLimit =
                    msg.status === 'complete' &&
                    (msg.metrics?.finishReason === 'length' ||
                      (!msg.metrics?.finishReason &&
                        outputTokens > 0 &&
                        outputTokens >= settings.generation.maxNewTokens));

                  if (msg.status === 'stopped') {
                    return (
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
                    );
                  }

                  if (hitLengthLimit) {
                    return (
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
                    );
                  }

                  return null;
                })()}
              </div>
            )}

            {msg.status !== 'streaming' && msg.status !== 'error' && (
              <div className="message-actions">
                <button
                  type="button"
                  className="msg-action-btn"
                  aria-label="Copy response"
                  title="Copy"
                  onClick={() => handleCopy(msg)}
                >
                  {copiedId === msg.id ? <CheckIcon /> : <CopyIcon />}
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
      })}
    </section>
  );
}
