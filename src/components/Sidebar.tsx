import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Conversation, DropdownMenuItem } from '../types.ts';
import { formatBytes, groupConversationsByDate } from '../lib/storage.ts';
import {
  BrandLogoIcon,
  CloseIcon,
  MoreDotsIcon,
  PlusIcon,
  SearchIcon,
  SettingsGearIcon,
  SidebarToggleIcon,
} from './Icons.tsx';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  storageBytes: number;
  activeModelLabel: string;
  activeModelLoaded: boolean;
  isOnline: boolean;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onCollapse: () => void;
  onOpenSettings: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenMenu: (anchor: HTMLElement, items: DropdownMenuItem[], anchorId?: string) => void;
}

export const Sidebar = memo(function Sidebar({
  conversations,
  activeConversationId,
  searchQuery,
  onSearchChange,
  searchInputRef,
  storageBytes,
  activeModelLabel,
  activeModelLoaded,
  isOnline,
  onSelectConversation,
  onNewChat,
  onCollapse,
  onOpenSettings,
  onRenameConversation,
  onDeleteConversation,
  onOpenMenu,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingId]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) => c.title.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q)
    );
  }, [conversations, searchQuery]);

  const groups = useMemo(
    () => groupConversationsByDate(filteredConversations),
    [filteredConversations]
  );

  const commitRename = () => {
    if (!editingId) return;
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameConversation(editingId, trimmed);
    }
    setEditingId(null);
    setDraftTitle('');
  };

  const cancelRename = () => {
    setEditingId(null);
    setDraftTitle('');
  };

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const chatCountLabel =
    conversations.length === 1 ? '1 chat' : `${conversations.length} chats`;

  return (
    <aside id="sidebar" className="sidebar" aria-label="Conversations">
      <div className="sidebar-header">
        <div className="app-brand">
          <div className="app-logo" aria-hidden="true">
            <BrandLogoIcon />
          </div>
          <span className="app-name">LocalMind</span>
        </div>
        <button
          id="sidebarCollapseBtn"
          type="button"
          className="icon-btn"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          onClick={onCollapse}
        >
          <SidebarToggleIcon />
        </button>
      </div>

      <div className="sidebar-controls">
        <button
          id="sidebarNewChatBtn"
          type="button"
          className="new-chat-btn"
          onClick={onNewChat}
        >
          <PlusIcon />
          <span>New Chat</span>
        </button>

        <div className="search-box">
          <SearchIcon className="search-box-icon" />
          <input
            ref={searchInputRef}
            id="sidebarSearchInput"
            type="search"
            className="search-input"
            placeholder="Search conversations..."
            aria-label="Search conversations"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              id="sidebarSearchClear"
              type="button"
              className="search-clear-btn"
              aria-label="Clear search"
              onClick={() => {
                onSearchChange('');
                searchInputRef.current?.focus();
              }}
            >
              <CloseIcon size={14} />
            </button>
          )}
        </div>
      </div>

      <nav id="sidebarHistory" className="sidebar-history" aria-label="Conversation history">
        {groups.length === 0 ? (
          <div className="sidebar-empty-state">
            {searchQuery.trim()
              ? 'No matching conversations'
              : 'No conversations yet'}
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="history-group">
              <div className="history-group-label">{group.label}</div>
              {group.items.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const isEditing = conv.id === editingId;
                return (
                  <div
                    key={conv.id}
                    className={`conversation-item${isActive ? ' active' : ''}`}
                    onClick={() => {
                      if (!isEditing) onSelectConversation(conv.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        onSelectConversation(conv.id);
                      }
                    }}
                  >
                    <div className="conversation-item-body">
                      {isEditing ? (
                        <input
                          ref={renameInputRef}
                          type="text"
                          className="conversation-rename-input"
                          value={draftTitle}
                          aria-label="Rename conversation"
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitRename();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              cancelRename();
                            }
                          }}
                        />
                      ) : (
                        <>
                          <span className="conversation-item-title">{conv.title}</span>
                          <span className="conversation-item-preview">
                            {conv.preview || 'New conversation'}
                          </span>
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <button
                        type="button"
                        className="conversation-menu-btn"
                        aria-label={`Options for ${conv.title}`}
                        title="Options"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenMenu(
                            e.currentTarget,
                            [
                              {
                                label: 'Rename',
                                icon: 'edit',
                                onClick: () => startRename(conv),
                              },
                              {
                                label: 'Delete',
                                icon: 'trash',
                                danger: true,
                                onClick: () => onDeleteConversation(conv.id),
                              },
                            ],
                            `conv-menu-${conv.id}`
                          );
                        }}
                      >
                        <MoreDotsIcon />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </nav>

      <div className="sidebar-footer">
        <button
          id="sidebarSettingsBtn"
          type="button"
          className="sidebar-settings-btn"
          onClick={onOpenSettings}
        >
          <span className="sidebar-settings-btn-left">
            <SettingsGearIcon />
            <span>Settings</span>
          </span>
        </button>

        <div className="sidebar-status-meta">
          <div className="sidebar-status-row">
            <span className="sidebar-model-pill">
              <span
                className={`model-status-dot${activeModelLoaded ? ' connected' : ''}`}
                aria-hidden="true"
              />
              <span id="sidebarModelStatus">{activeModelLabel}</span>
            </span>
          </div>
          <div className="sidebar-status-row">
            <span id="sidebarStorageStatus">
              {chatCountLabel} · {formatBytes(storageBytes)}
            </span>
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </div>
        </div>
      </div>
    </aside>
  );
});
