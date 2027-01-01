import { memo, useCallback, useState } from 'react';
import type { ChatMessage, MessageFeedback } from '../types.ts';
import { formatBytesCompact } from '../lib/fileAttachments.ts';
import { formatTimestamp } from '../lib/storage.ts';
import {
  BookmarkIcon,
  BrandLogoIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ComposeIcon,
  CopyIcon,
  LayoutPanelIcon,
  PaperclipIcon,
  RefreshIcon,
  StopSquareIcon,
  ThumbDownIcon,
  ThumbUpIcon,
  VolumeIcon,
} from './Icons.tsx';
import { MarkdownContent } from './MarkdownContent.tsx';

interface MessageListProps {
  messages: ChatMessage[];
  showTimestamps: boolean;
  markdownRendering: boolean;
  syntaxHighlighting: boolean;
  maxNewTokens: number;
  isGenerating: boolean;
  highlightedMessageId?: string | null;
  onCopyMessage: (content: string) => Promise<boolean>;
  onEditUserMessage: (userMessageId: string, newContent: string) => void;
  onContinue: (assistantMessageId: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onFeedback: (assistantMessageId: string, feedback: MessageFeedback) => void;
  onSwitchVersion?: (assistantMessageId: string, nextIndex: number) => void;
  onOpenCanvas?: (title: string, language: string, code: string, mode: 'edit' | 'preview') => void;
  onSaveMemory?: (text: string) => void;
  onToast: (message: string) => void;
}

interface MessageRowProps {
  msg: ChatMessage;
  showTimestamps: boolean;
  markdownRendering: boolean;
  syntaxHighlighting: boolean;
  maxNewTokens: number;
  isGenerating: boolean;
  isHighlighted?: boolean;
  isSpeaking?: boolean;
  onToggleSpeak?: (messageId: string, content: string) => void;
  onCopyMessage: (content: string) => Promise<boolean>;
  onEditUserMessage: (userMessageId: string, newContent: string) => void;
  onContinue: (assistantMessageId: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onFeedback: (assistantMessageId: string, feedback: MessageFeedback) => void;
  onSwitchVersion?: (assistantMessageId: string, nextIndex: number) => void;
  onOpenCanvas?: (title: string, language: string, code: string, mode: 'edit' | 'preview') => void;
  onSaveMemory?: (text: string) => void;
  onToast: (message: string) => void;
}

const MessageRow = memo(function MessageRow({
  msg,
  showTimestamps,
  markdownRendering,
  syntaxHighlighting,
  maxNewTokens,
  isGenerating,
  isHighlighted = false,
  isSpeaking = false,
  onToggleSpeak,
  onCopyMessage,
  onEditUserMessage,
  onContinue,
  onRegenerate,
  onRetry,
  onFeedback,
  onSwitchVersion,
  onOpenCanvas,
  onSaveMemory,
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
      <article
        className={`message-row user${isHighlighted ? ' message-highlighted' : ''}`}
        data-message-id={msg.id}
      >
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
                <>
                  {onSaveMemory && (
                    <button
                      type="button"
                      className="msg-action-btn"
                      aria-label="Save to memory"
                      title="Remember this fact"
                      onClick={() => onSaveMemory(msg.content)}
                    >
                      <BookmarkIcon />
                    </button>
                  )}
                  <button
                    type="button"
                    className="msg-action-btn"
                    aria-label="Edit message"
                    title="Edit message"
                    onClick={startEdit}
                  >
                    <ComposeIcon />
                  </button>
                </>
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

  const versionCount = msg.versions?.length ?? 0;
  const activeVersionIdx =
    versionCount > 0
      ? Math.min(versionCount - 1, Math.max(0, msg.activeVersionIndex ?? versionCount - 1))
      : 0;

  return (
    <article
      className={`message-row assistant${isHighlighted ? ' message-highlighted' : ''}`}
      data-message-id={msg.id}
    >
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

      {msg.toolResults && msg.toolResults.length > 0 && (
        <details className="thinking-block">
          <summary className="thinking-summary">
            Used {msg.toolResults.length} local tool{msg.toolResults.length === 1 ? '' : 's'}:{' '}
            {msg.toolResults.map((t) => t.tool).join(', ')}
          </summary>
          <div className="thinking-content">
            {msg.toolResults
              .map(
                (t) =>
                  `${t.tool} (${t.status === 'ok' ? `${t.durationMs}ms` : 'error'}) — ${t.summary}\n${t.output}`
              )
              .join('\n\n')}
          </div>
        </details>
      )}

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
            onOpenCanvas={onOpenCanvas}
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
          {versionCount > 1 && onSwitchVersion && (
            <div className="version-switcher" aria-label="Response versions">
              <button
                type="button"
                className="msg-action-btn"
                style={{ width: 26, height: 26 }}
                aria-label="Previous version"
                disabled={activeVersionIdx <= 0 || isGenerating}
                onClick={() => onSwitchVersion(msg.id, activeVersionIdx - 1)}
              >
                <ChevronLeftIcon />
              </button>
              <span className="version-counter">
                {activeVersionIdx + 1} / {versionCount}
              </span>
              <button
                type="button"
                className="msg-action-btn"
                style={{ width: 26, height: 26 }}
                aria-label="Next version"
                disabled={activeVersionIdx >= versionCount - 1 || isGenerating}
                onClick={() => onSwitchVersion(msg.id, activeVersionIdx + 1)}
              >
                <ChevronRightIcon />
              </button>
            </div>
          )}
          <button
            type="button"
            className="msg-action-btn"
            aria-label="Copy response"
            title="Copy"
            onClick={handleCopy}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </button>
          {onToggleSpeak && msg.content.trim().length > 0 && (
            <button
              type="button"
              className={`msg-action-btn${isSpeaking ? ' active-feedback' : ''}`}
              aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
              title={isSpeaking ? 'Stop speaking' : 'Read aloud'}
              onClick={() => onToggleSpeak(msg.id, msg.content)}
            >
              {isSpeaking ? <StopSquareIcon /> : <VolumeIcon />}
            </button>
          )}
          {onOpenCanvas && msg.content.trim().length > 0 && (
            <button
              type="button"
              className="msg-action-btn"
              aria-label="Open reply in Canvas editor"
              title="Edit in Canvas"
              onClick={() => onOpenCanvas('draft.md', 'markdown', msg.content, 'edit')}
            >
              <LayoutPanelIcon />
            </button>
          )}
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
  highlightedMessageId,
  onCopyMessage,
  onEditUserMessage,
  onContinue,
  onRegenerate,
  onRetry,
  onFeedback,
  onSwitchVersion,
  onOpenCanvas,
  onSaveMemory,
  onToast,
}: MessageListProps) {
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const handleToggleSpeak = useCallback((messageId: string, content: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onToast('Read-aloud is not supported in this browser.');
      return;
    }
    const synth = window.speechSynthesis;
    if (speakingId === messageId) {
      synth.cancel();
      setSpeakingId(null);
      return;
    }
    synth.cancel();
    // Strip markdown fences and symbols gently so TTS sounds natural
    const cleanText = content
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/```[\s\S]*?```/g, ' code block omitted. ')
      .replace(/[#*_`>~]/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();
    if (!cleanText) return;
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(messageId);
    synth.speak(utterance);
  }, [onToast, speakingId]);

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
          isHighlighted={highlightedMessageId === msg.id}
          isSpeaking={speakingId === msg.id}
          onToggleSpeak={handleToggleSpeak}
          onCopyMessage={onCopyMessage}
          onEditUserMessage={onEditUserMessage}
          onContinue={onContinue}
          onRegenerate={onRegenerate}
          onRetry={onRetry}
          onFeedback={onFeedback}
          onSwitchVersion={onSwitchVersion}
          onOpenCanvas={onOpenCanvas}
          onSaveMemory={onSaveMemory}
          onToast={onToast}
        />
      ))}
    </section>
  );
});
