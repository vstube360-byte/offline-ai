import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  ConfirmDialogState,
  ConversationDetailsInfo,
  DropdownMenuItem,
  ToastItem,
} from '../types.ts';
import { CloseIcon, MenuIcon } from './Icons.tsx';

interface ConfirmModalProps {
  state: ConfirmDialogState;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({ state, onCancel, onConfirm }: ConfirmModalProps) {
  if (!state.open) return null;

  return (
    <div
      id="confirmModal"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="confirm-dialog">
        <h3 id="confirmTitle" className="confirm-title">
          {state.title}
        </h3>
        <p id="confirmMessage" className="confirm-message">
          {state.message}
        </p>
        <div className="confirm-actions">
          <button
            id="confirmCancelBtn"
            type="button"
            className="btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            id="confirmActionBtn"
            type="button"
            className={state.danger ? 'btn-danger' : 'btn-secondary'}
            onClick={onConfirm}
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DetailsModalProps {
  info: ConversationDetailsInfo | null;
  onClose: () => void;
}

export function DetailsModal({ info, onClose }: DetailsModalProps) {
  if (!info) return null;

  return (
    <div
      id="detailsModal"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detailsTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="confirm-dialog">
        <div className="settings-header" style={{ padding: '0 0 12px', marginBottom: 14 }}>
          <h3 id="detailsTitle" className="confirm-title" style={{ margin: 0 }}>
            Conversation Details
          </h3>
          <button
            id="detailsCloseBtn"
            type="button"
            className="icon-btn"
            aria-label="Close details"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        <div id="detailsBody" className="details-list">
          <div className="details-row">
            <span className="details-row-label">Title</span>
            <span className="details-row-val">{info.title}</span>
          </div>
          <div className="details-row">
            <span className="details-row-label">Created</span>
            <span className="details-row-val">{info.createdAt}</span>
          </div>
          <div className="details-row">
            <span className="details-row-label">Updated</span>
            <span className="details-row-val">{info.updatedAt}</span>
          </div>
          <div className="details-row">
            <span className="details-row-label">Messages</span>
            <span className="details-row-val">{info.messageCount}</span>
          </div>
          <div className="details-row">
            <span className="details-row-label">Characters</span>
            <span className="details-row-val">{info.characterCount.toLocaleString()}</span>
          </div>
          {typeof info.estimatedTokens === 'number' && (
            <div className="details-row">
              <span className="details-row-label">Est. tokens</span>
              <span className="details-row-val">{info.estimatedTokens.toLocaleString()}</span>
            </div>
          )}
          {info.modelId && (
            <div className="details-row">
              <span className="details-row-label">Last model</span>
              <span className="details-row-val">
                {info.modelId}
                {info.runtime ? ` (${info.runtime})` : ''}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export interface DropdownState {
  open: boolean;
  anchorRect: DOMRect | null;
  anchorId?: string;
  items: DropdownMenuItem[];
}

interface DropdownMenuProps {
  state: DropdownState;
  onClose: () => void;
}

export function DropdownMenu({ state, onClose }: DropdownMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({
    top: -9999,
    left: -9999,
  });

  useLayoutEffect(() => {
    if (!state.open || !state.anchorRect || !menuRef.current) return;
    const menuRect = menuRef.current.getBoundingClientRect();
    const rect = state.anchorRect;

    let top = rect.bottom + 6;
    if (top + menuRect.height > window.innerHeight - 12) {
      top = Math.max(12, rect.top - menuRect.height - 6);
    }

    let left = rect.right - menuRect.width;
    if (left < 12) {
      left = Math.min(rect.left, window.innerWidth - menuRect.width - 12);
    }
    if (left < 12) left = 12;

    setPosition({ top, left });
  }, [state]);

  useEffect(() => {
    if (!state.open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('button')) {
          onClose();
        }
      }
    };
    const handleResize = () => onClose();
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [state.open, onClose]);

  if (!state.open) return null;

  return (
    <div
      ref={menuRef}
      id="globalDropdown"
      className="dropdown-menu"
      role="menu"
      style={{ top: position.top, left: position.left }}
    >
      {state.items.map((item, idx) => {
        if (item.divider) {
          return <div key={`div-${idx}`} className="dropdown-divider" />;
        }
        if (item.note) {
          return (
            <div key={`note-${idx}`} className="dropdown-note">
              {item.note}
            </div>
          );
        }
        return (
          <button
            key={`item-${idx}`}
            type="button"
            className={`dropdown-item${item.danger ? ' danger' : ''}`}
            role="menuitem"
            onClick={() => {
              onClose();
              item.onClick?.();
            }}
          >
            {item.icon && <MenuIcon name={item.icon} />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ToastContainer({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div id="toastContainer" className="toast-container" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast${toast.exiting ? ' toast-exit' : ''}`}
          role="status"
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
