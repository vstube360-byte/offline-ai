import { memo } from 'react';
import type { ActiveModelStatus, DropdownMenuItem } from '../types.ts';
import {
  ChevronDownIcon,
  ComposeIcon,
  MoreDotsIcon,
  SidebarToggleIcon,
} from './Icons.tsx';

interface HeaderProps {
  title: string;
  activeModelName: string | null;
  activeStatus: ActiveModelStatus;
  cachedModelName?: string | null;
  cachedModelId?: string | null;
  cachedRuntime?: import('../types.ts').RuntimeId | null;
  onLoadCachedModel?: (modelId: string, runtime: import('../types.ts').RuntimeId) => void;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  onOpenModelLibrary: () => void;
  onUnloadModel: () => void;
  onOpenMenu: (anchor: HTMLElement, items: DropdownMenuItem[], anchorId?: string) => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
  onImportConversations: () => void;
  onShowDetails: () => void;
  onClearConversation: () => void;
}

export const Header = memo(function Header({
  title,
  activeModelName,
  activeStatus,
  cachedModelName,
  cachedModelId,
  cachedRuntime,
  onLoadCachedModel,
  onToggleSidebar,
  onNewChat,
  onOpenModelLibrary,
  onUnloadModel,
  onOpenMenu,
  onExportMarkdown,
  onExportJson,
  onImportConversations,
  onShowDetails,
  onClearConversation,
}: HeaderProps) {
  const isLoaded = activeStatus.state === 'loaded' && activeModelName;
  const isLoading = activeStatus.state === 'loading' || activeStatus.state === 'downloading';
  const hasCachedReady = !isLoaded && !isLoading && Boolean(cachedModelName && cachedModelId && cachedRuntime);

  const selectorLabel = isLoaded
    ? `${activeModelName} (${activeStatus.runtime === 'webllm' ? 'WebLLM' : activeStatus.runtime === 'transformers' ? 'TF.js' : 'ONNX'})`
    : isLoading
      ? `Loading ${Math.round(activeStatus.progress * 100)}%`
      : hasCachedReady
        ? `${cachedModelName} (Cached)`
        : 'No model connected';

  return (
    <header className="chat-header">
      <div className="chat-header-left">
        <button
          id="headerSidebarToggle"
          type="button"
          className="icon-btn"
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
          onClick={onToggleSidebar}
        >
          <SidebarToggleIcon />
        </button>
        <span id="headerChatTitle" className="chat-title-display">
          {title}
        </span>
      </div>

      <div className="chat-header-center">
        <button
          id="modelSelectorBtn"
          type="button"
          className="model-selector-btn"
          aria-haspopup="dialog"
          onClick={(e) => {
            e.stopPropagation();
            if (isLoaded) {
              onOpenMenu(
                e.currentTarget,
                [
                  {
                    note: `Loaded: ${activeModelName} · ${activeStatus.runtime?.toUpperCase()} (${activeStatus.backend?.toUpperCase()})${activeStatus.initTimeMs ? ` · Init ${(activeStatus.initTimeMs / 1000).toFixed(1)}s` : ''}${activeStatus.usingWorker ? ' · Worker' : ' · Main thread'}`,
                  },
                  { divider: true },
                  {
                    label: 'Open Model Library',
                    icon: 'cpu',
                    onClick: onOpenModelLibrary,
                  },
                  {
                    label: 'Unload current model',
                    icon: 'trash',
                    danger: true,
                    onClick: onUnloadModel,
                  },
                ],
                'modelSelectorBtn'
              );
            } else if (hasCachedReady && cachedModelId && cachedRuntime && onLoadCachedModel) {
              onOpenMenu(
                e.currentTarget,
                [
                  {
                    note: `Cached offline: ${cachedModelName} (${cachedRuntime.toUpperCase()})`,
                  },
                  { divider: true },
                  {
                    label: 'Load cached model',
                    icon: 'cpu',
                    onClick: () => onLoadCachedModel(cachedModelId, cachedRuntime),
                  },
                  {
                    label: 'Open Model Library',
                    icon: 'sliders',
                    onClick: onOpenModelLibrary,
                  },
                ],
                'modelSelectorBtn'
              );
            } else {
              onOpenModelLibrary();
            }
          }}
        >
          <span
            className={`model-status-dot${isLoaded ? ' connected' : ''}`}
            aria-hidden="true"
          />
          <span>{selectorLabel}</span>
          <ChevronDownIcon />
        </button>
      </div>

      <div className="chat-header-right">
        <button
          id="headerNewChatBtn"
          type="button"
          className="icon-btn"
          aria-label="New chat"
          title="New chat"
          onClick={onNewChat}
        >
          <ComposeIcon />
        </button>
        <button
          id="headerMoreBtn"
          type="button"
          className="icon-btn"
          aria-label="More options"
          title="More options"
          aria-haspopup="menu"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(
              e.currentTarget,
              [
                { label: 'Export as Markdown', icon: 'download', onClick: onExportMarkdown },
                { label: 'Export as JSON', icon: 'download', onClick: onExportJson },
                { label: 'Import conversations', icon: 'upload', onClick: onImportConversations },
                { label: 'Conversation details', icon: 'info', onClick: onShowDetails },
                { divider: true },
                {
                  label: 'Clear conversation',
                  icon: 'trash',
                  danger: true,
                  onClick: onClearConversation,
                },
              ],
              'headerMoreBtn'
            );
          }}
        >
          <MoreDotsIcon />
        </button>
      </div>
    </header>
  );
});
