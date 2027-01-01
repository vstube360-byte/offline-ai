import { useEffect, useState } from 'react';
import type { Folder } from '../types.ts';
import { CloseIcon } from './Icons.tsx';

interface FolderModalProps {
  open: boolean;
  editingFolder: Folder | null;
  onClose: () => void;
  onSave: (name: string, systemPrompt: string, existingId?: string) => void;
  onDelete?: (folderId: string) => void;
}

export function FolderModal({
  open,
  editingFolder,
  onClose,
  onSave,
  onDelete,
}: FolderModalProps) {
  const [name, setName] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');

  useEffect(() => {
    if (open) {
      setName(editingFolder?.name ?? '');
      setSystemPrompt(editingFolder?.systemPrompt ?? '');
    }
  }, [open, editingFolder]);

  if (!open) return null;

  const trimmedName = name.trim();

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folderModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-dialog" style={{ maxWidth: 460 }}>
        <div className="settings-header">
          <h2 id="folderModalTitle" className="settings-title">
            {editingFolder ? 'Edit Project Folder' : 'New Project Folder'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="settings-content">
          <div className="settings-section">
            <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
              <label htmlFor="folderNameInput" className="setting-label">
                Folder name
              </label>
              <input
                id="folderNameInput"
                type="text"
                className="search-input"
                style={{ padding: '0 10px' }}
                placeholder="e.g. Study Notes, Coding, Writing"
                value={name}
                maxLength={60}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && trimmedName) {
                    e.preventDefault();
                    onSave(trimmedName, systemPrompt.trim(), editingFolder?.id);
                  }
                }}
              />
            </div>

            <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
              <label htmlFor="folderPromptInput" className="setting-label">
                Project instructions (optional)
              </label>
              <span className="setting-desc">
                Added to OAi&apos;s system prompt for every chat inside this folder.
              </span>
              <textarea
                id="folderPromptInput"
                className="search-input"
                style={{ height: 96, padding: '8px 10px', resize: 'vertical' }}
                placeholder="e.g. Respond with concise study flashcards and examples."
                value={systemPrompt}
                maxLength={2000}
                onChange={(e) => setSystemPrompt(e.target.value)}
              />
            </div>

            <div className="confirm-actions" style={{ justifyContent: editingFolder && onDelete ? 'space-between' : 'flex-end' }}>
              {editingFolder && onDelete && (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => onDelete(editingFolder.id)}
                >
                  Delete Folder
                </button>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!trimmedName}
                  onClick={() => onSave(trimmedName, systemPrompt.trim(), editingFolder?.id)}
                >
                  {editingFolder ? 'Save' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
