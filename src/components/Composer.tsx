import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { ActiveModelStatus, DropdownMenuItem } from '../types.ts';
import { ArrowUpIcon, PaperclipIcon, PlusIcon, StopSquareIcon } from './Icons.tsx';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  enterToSend: boolean;
  isGenerating: boolean;
  activeStatus: ActiveModelStatus;
  activeModelName: string | null;
  isOnline: boolean;
  contextInfoText: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onOpenModelLibrary: () => void;
  onImportConversations: () => void;
  onInsertPrompt: (text: string) => void;
  onToggleTimestamps: () => void;
  onToast: (message: string) => void;
  onOpenMenu: (anchor: HTMLElement, items: DropdownMenuItem[], anchorId?: string) => void;
}

export function Composer({
  value,
  onChange,
  enterToSend,
  isGenerating,
  activeStatus,
  activeModelName,
  isOnline,
  contextInfoText,
  onSend,
  onStop,
  onOpenModelLibrary,
  onImportConversations,
  onInsertPrompt,
  onToggleTimestamps,
  onToast,
  onOpenMenu,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || isGenerating) return;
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

  const canSend = value.trim().length > 0 && !isGenerating;
  const isLoaded = activeStatus.state === 'loaded' && Boolean(activeModelName);
  const isLoading = activeStatus.state === 'loading' || activeStatus.state === 'downloading';

  const noticeText = isLoaded
    ? `Local inference active: ${activeModelName} (${activeStatus.runtime === 'webllm' ? 'WebLLM' : 'TF.js'} · ${activeStatus.backend?.toUpperCase()})${!isOnline ? ' · Offline' : ''}`
    : isLoading
      ? `${activeStatus.state === 'downloading' ? 'Downloading' : 'Loading'} ${activeModelName ?? 'model'} (${Math.round(activeStatus.progress * 100)}%)`
      : 'No model loaded. Open the model selector above to download and run a local AI model.';

  return (
    <div className="composer-wrapper">
      <div className="composer-inner">
        <div className="composer-box">
          <textarea
            ref={textareaRef}
            id="composerTextarea"
            className="composer-textarea"
            rows={1}
            placeholder="Message your AI..."
            aria-label="Message your AI"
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
                aria-label="Attach file"
                title="File attachments are not supported by local text models yet"
                onClick={() => onToast('File attachments are not supported by current text-only runtimes')}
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
}
