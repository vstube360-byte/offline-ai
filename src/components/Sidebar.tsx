import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Conversation, DropdownMenuItem, Folder, SearchMatchResult } from '../types.ts';
import { formatBytes, groupConversationsByDate } from '../lib/storage.ts';
import {
  BrandLogoIcon,
  CloseIcon,
  FolderIcon,
  MoreDotsIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  SettingsGearIcon,
  SidebarToggleIcon,
} from './Icons.tsx';

interface SidebarProps {
  conversations: Conversation[];
  folders: Folder[];
  activeConversationId: string | null;
  searchQuery: string;
  searchMatchingIds?: string[] | null;
  searchMatchesByConv?: Record<string, SearchMatchResult>;
  onSearchChange: (q: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  storageBytes: number;
  activeModelLabel: string;
  activeModelLoaded: boolean;
  isOnline: boolean;
  onSelectConversation: (id: string, targetMessageId?: string) => void;
  onNewChat: () => void;
  onNewFolder: () => void;
  onEditFolder: (folder: Folder) => void;
  onMoveToFolder: (conversationId: string, folderId: string | null) => void;
  onTogglePin: (conversationId: string) => void;
  onCollapse: () => void;
  onOpenSettings: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenMenu: (anchor: HTMLElement, items: DropdownMenuItem[], anchorId?: string) => void;
}

export const Sidebar = memo(function Sidebar({
  conversations,
  folders,
  activeConversationId,
  searchQuery,
  searchMatchingIds = null,
  searchMatchesByConv = {},
  onSearchChange,
  searchInputRef,
  storageBytes,
  activeModelLabel,
  activeModelLoaded,
  isOnline,
  onSelectConversation,
  onNewChat,
  onNewFolder,
  onEditFolder,
  onMoveToFolder,
  onTogglePin,
  onCollapse,
  onOpenSettings,
  onRenameConversation,
  onDeleteConversation,
  onOpenMenu,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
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
    if (searchMatchingIds) {
      const allowed = new Set(searchMatchingIds);
      return conversations.filter((c) => allowed.has(c.id));
    }
    return conversations.filter(
      (c) => c.title.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q)
    );
  }, [conversations, searchMatchingIds, searchQuery]);

  const isSearching = searchQuery.trim().length > 0;
  const pinnedItems = useMemo(
    () => (isSearching ? [] : filteredConversations.filter((c) => c.pinned)),
    [filteredConversations, isSearching]
  );

  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const folderGroups = useMemo(() => {
    if (isSearching) return [];
    return folders.map((folder) => ({
      folder,
      items: filteredConversations.filter((c) => !c.pinned && c.folderId === folder.id),
    }));
  }, [filteredConversations, folders, isSearching]);

  const ungroupedConversations = useMemo(
    () =>
      isSearching
        ? filteredConversations
        : filteredConversations.filter((c) => !c.pinned && (!c.folderId || !folderIds.has(c.folderId))),
    [filteredConversations, folderIds, isSearching]
  );

  const dateGroups = useMemo(
    () => groupConversationsByDate(ungroupedConversations),
    [ungroupedConversations]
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

  const renderConversationItem = (conv: Conversation) => {
    const isActive = conv.id === activeConversationId;
    const isEditing = conv.id === editingId;
    const searchHit = isSearching ? searchMatchesByConv[conv.id] : undefined;

    return (
      <div
        key={conv.id}
        className={`conversation-item${isActive ? ' active' : ''}`}
        onClick={() => {
          if (!isEditing) onSelectConversation(conv.id, searchHit?.messageId);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelectConversation(conv.id, searchHit?.messageId);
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
              <span className="conversation-item-title">
                {conv.pinned ? '• ' : ''}
                {conv.title}
              </span>
              <span className="conversation-item-preview">
                {searchHit
                  ? searchHit.snippet
                  : conv.preview || 'New conversation'}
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
              const menuItems: DropdownMenuItem[] = [
                {
                  label: conv.pinned ? 'Unpin' : 'Pin to top',
                  icon: 'pin',
                  onClick: () => onTogglePin(conv.id),
                },
                {
                  label: 'Rename',
                  icon: 'edit',
                  onClick: () => startRename(conv),
                },
              ];
              if (folders.length > 0) {
                menuItems.push({ divider: true });
                for (const f of folders) {
                  if (f.id === conv.folderId) continue;
                  menuItems.push({
                    label: `Move to ${f.name}`,
                    icon: 'folder',
                    onClick: () => onMoveToFolder(conv.id, f.id),
                  });
                }
                if (conv.folderId) {
                  menuItems.push({
                    label: 'Remove from folder',
                    icon: 'folder',
                    onClick: () => onMoveToFolder(conv.id, null),
                  });
                }
              }
              menuItems.push(
                { divider: true },
                {
                  label: 'Delete',
                  icon: 'trash',
                  danger: true,
                  onClick: () => onDeleteConversation(conv.id),
                }
              );
              onOpenMenu(e.currentTarget, menuItems, `conv-menu-${conv.id}`);
            }}
          >
            <MoreDotsIcon />
          </button>
        )}
      </div>
    );
  };

  const chatCountLabel =
    conversations.length === 1 ? '1 chat' : `${conversations.length} chats`;

  const hasAnyRendered =
    pinnedItems.length > 0 || folderGroups.length > 0 || dateGroups.length > 0;

  return (
    <aside id="sidebar" className="sidebar" aria-label="Conversations">
      <div className="sidebar-header">
        <div className="app-brand">
          <div className="app-logo" aria-hidden="true">
            <BrandLogoIcon />
          </div>
          <span className="app-name">OAi</span>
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
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            id="sidebarNewChatBtn"
            type="button"
            className="new-chat-btn"
            style={{ flex: 1 }}
            onClick={onNewChat}
          >
            <PlusIcon />
            <span>New Chat</span>
          </button>
          <button
            id="sidebarNewFolderBtn"
            type="button"
            className="icon-btn"
            style={{ border: '1px solid var(--border-subtle)', background: 'var(--bg-surface-2)', height: 40, width: 40, minWidth: 40 }}
            aria-label="New project folder"
            title="New project folder"
            onClick={onNewFolder}
          >
            <FolderIcon />
          </button>
        </div>

        <div className="search-box">
          <SearchIcon className="search-box-icon" />
          <input
            ref={searchInputRef}
            id="sidebarSearchInput"
            type="search"
            className="search-input"
            placeholder="Search titles & messages..."
            aria-label="Search conversations and messages"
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
        {!hasAnyRendered ? (
          <div className="sidebar-empty-state">
            {isSearching
              ? 'No matching conversations or messages'
              : 'No conversations yet'}
          </div>
        ) : (
          <>
            {pinnedItems.length > 0 && (
              <div className="history-group">
                <div className="history-group-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <PinIcon />
                  <span>Pinned</span>
                </div>
                {pinnedItems.map(renderConversationItem)}
              </div>
            )}

            {folderGroups.map(({ folder, items }) => {
              const collapsed = Boolean(collapsedFolders[folder.id]);
              return (
                <div key={folder.id} className="history-group">
                  <div className="folder-group-header">
                    <button
                      type="button"
                      className="folder-toggle-btn"
                      aria-expanded={!collapsed}
                      onClick={() =>
                        setCollapsedFolders((prev) => ({ ...prev, [folder.id]: !prev[folder.id] }))
                      }
                    >
                      <FolderIcon />
                      <span className="folder-toggle-name">{folder.name}</span>
                      <span className="folder-toggle-count">{items.length}</span>
                    </button>
                    <button
                      type="button"
                      className="conversation-menu-btn"
                      style={{ width: 24, height: 24 }}
                      aria-label={`Edit folder ${folder.name}`}
                      title="Edit folder & instructions"
                      onClick={() => onEditFolder(folder)}
                    >
                      <MoreDotsIcon />
                    </button>
                  </div>
                  {!collapsed && items.map(renderConversationItem)}
                </div>
              );
            })}

            {dateGroups.map((group) => (
              <div key={group.label} className="history-group">
                <div className="history-group-label">{group.label}</div>
                {group.items.map(renderConversationItem)}
              </div>
            ))}
          </>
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
