import { memo, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import type { ActiveModelStatus, ChatAttachment, DropdownMenuItem } from '../types.ts';
import { ATTACH_ACCEPT, formatBytesCompact } from '../lib/fileAttachments.ts';
import { ArrowUpIcon, CloseIcon, PaperclipIcon, PlusIcon, StopSquareIcon } from './Icons.tsx';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: ChatAttachment[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveAttachment: (id: string) => void;
  enterToSend: boolean;
  isGenerating: boolean;
  activeStatus: ActiveModelStatus;
  activeModelName: string | null;
  activeModelSupportsVision?: boolean;
  isOnline: boolean;
  contextInfoText: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onOpenModelLibrary: () => void;
  onImportConversations: () => void;
  onInsertPrompt: (text: string) => void;
  onToggleTimestamps: () => void;
  onOpenMenu: (anchor: HTMLElement, items: DropdownMenuItem[], anchorId?: string) => void;
}

export const Composer = memo(function Composer({
  value,
  onChange,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  enterToSend,
  isGenerating,
  activeStatus,
  activeModelName,
  activeModelSupportsVision = false,
  isOnline,
  contextInfoText,
  onSend,
  onStop,
  onOpenModelLibrary,
  onImportConversations,
  onInsertPrompt,
  onToggleTimestamps,
  onOpenMenu,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if ((!trimmed && attachments.length === 0) || isGenerating) return;
    onSend(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      if (enterToSend && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        submit();
      } else if (!enterToSend && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        submit();
      }
    }
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      if (!isDragging) setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
      textareaRef.current?.focus();
    }
  };

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isGenerating;
  const isLoaded = activeStatus.state === 'loaded' && Boolean(activeModelName);
  const isLoading = activeStatus.state === 'loading' || activeStatus.state === 'downloading';
  const hasStagedImage = attachments.some((att) => att.kind === 'image');

  const noticeText = isLoaded
    ? `Local inference active: ${activeModelName} (${activeStatus.runtime === 'webllm' ? 'WebLLM' : 'TF.js'} · ${activeStatus.backend?.toUpperCase()})${!isOnline ? ' · Offline' : ''}`
    : isLoading
      ? `${activeStatus.state === 'downloading' ? 'Downloading' : 'Loading'} ${activeModelName ?? 'model'} (${Math.round(activeStatus.progress * 100)}%)`
      : 'No model loaded. Open the model selector above to download and run a local AI model.';

  return (
    <div className="composer-wrapper">
      <div className="composer-inner">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ATTACH_ACCEPT}
          hidden
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onAddFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <div
          className={`composer-box${isDragging ? ' drag-active' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {attachments.length > 0 && (
            <div className="composer-attachments" aria-label="Attached files">
              {attachments.map((att) => {
                const isImage = att.kind === 'image' && Boolean(att.dataUrl);
                const chipTitle = isImage
                  ? `${att.name}${att.width && att.height ? ` (${att.width}×${att.height})` : ''}${att.truncated ? ' · resized locally' : ''}`
                  : att.truncated
                    ? `${att.name} (truncated to fit local memory)`
                    : att.name;
                return (
                  <span key={att.id} className="attachment-chip" title={chipTitle}>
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
                    <button
                      type="button"
                      className="attachment-chip-remove"
                      aria-label={`Remove ${att.name}`}
                      title={`Remove ${att.name}`}
                      onClick={() => onRemoveAttachment(att.id)}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {hasStagedImage && !activeModelSupportsVision && (
            <div className="composer-vision-hint" role="note">
              <span>
                {isLoaded
                  ? `${activeModelName} is text-only and cannot read images.`
                  : 'Image understanding requires a vision model.'}{' '}
                Switch to{' '}
                <button
                  type="button"
                  className="composer-vision-hint-btn"
                  onClick={onOpenModelLibrary}
                >
                  Phi-3.5 Vision Instruct
                </button>{' '}
                in the Model Library.
              </span>
            </div>
          )}

          <textarea
            ref={textareaRef}
            id="composerTextarea"
            className="composer-textarea"
            rows={1}
            placeholder={
              isDragging
                ? 'Drop images, text, or code files to attach...'
                : attachments.length > 0
                  ? hasStagedImage
                    ? 'Ask about the attached image or file...'
                    : 'Ask about the attached file(s)...'
                  : 'Message OAi...'
            }
            aria-label="Message OAi"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
          />

          <div className="composer-toolbar">
            <div className="composer-toolbar-left">
              <button
                id="composerAttachBtn"
                type="button"
                className="icon-btn"
                aria-label="Attach image, text, or code file"
                title="Attach images (.png, .jpg, .webp, .gif), text, markdown, JSON, CSV, or code files (processed locally)"
                onClick={openFilePicker}
              >
                <PaperclipIcon />
              </button>
              <button
                id="composerMoreBtn"
                type="button"
                className="icon-btn"
                aria-label="Additional actions"
                title="Additional actions"
                aria-haspopup="menu"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMenu(
                    e.currentTarget,
                    [
                      {
                        label: 'Attach image or file (local)',
                        icon: 'paperclip',
                        onClick: openFilePicker,
                      },
                      {
                        label: 'Open Model Library',
                        icon: 'cpu',
                        onClick: onOpenModelLibrary,
                      },
                      {
                        label: 'Insert code prompt',
                        icon: 'edit',
                        onClick: () => {
                          onInsertPrompt('Write a clean JavaScript debounce function with comments and an example.');
                          textareaRef.current?.focus();
                        },
                      },
                      {
                        label: 'Import conversations',
                        icon: 'upload',
                        onClick: onImportConversations,
                      },
                      { divider: true },
                      {
                        label: 'Toggle timestamps',
                        icon: 'sliders',
                        onClick: onToggleTimestamps,
                      },
                    ],
                    'composerMoreBtn'
                  );
                }}
              >
                <PlusIcon />
              </button>
            </div>

            <div className="composer-toolbar-right">
              {isGenerating ? (
                <button
                  id="composerStopBtn"
                  type="button"
                  className="composer-stop-btn"
                  aria-label="Stop generation"
                  title="Stop generation"
                  onClick={onStop}
                >
                  <StopSquareIcon />
                </button>
              ) : (
                <button
                  id="composerSendBtn"
                  type="button"
                  className="composer-send-btn"
                  aria-label="Send message"
                  title="Send message"
                  disabled={!canSend}
                  onClick={submit}
                >
                  <ArrowUpIcon />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="composer-notice">
          {noticeText}
          {contextInfoText ? ` · ${contextInfoText}` : ''}
        </div>
      </div>
    </div>
  );
});
