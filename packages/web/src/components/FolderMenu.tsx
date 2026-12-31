import type { WorkspaceNavigationState } from '@beads-viz/shared';
import { type FormEvent, useState } from 'react';
import { ArrowUp, ChevronRight, Folder, RefreshCw } from '../adapters/icon-adapter.js';
import type { ConnectionState } from '../adapters/realtime-client-adapter.js';

const CONNECTION_NAMES: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
  offline: 'Offline'
};

export function shortPath(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+/, '~');
}

export interface FolderMenuProps {
  rootPath: string | null;
  folders: WorkspaceNavigationState | null;
  connection: ConnectionState;
  isBusy: boolean;
  error: string | null;
  onOpenFolder: (path: string) => Promise<boolean>;
  onSync: () => void;
}

export function FolderMenu(props: FolderMenuProps) {
  const { rootPath, folders, connection, isBusy, error, onOpenFolder, onSync } = props;
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);

  const close = () => {
    setIsOpen(false);
    setDraft(null);
  };
  const open = async (path: string) => {
    if (await onOpenFolder(path)) close();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const path = (draft ?? rootPath ?? '').trim();
    if (path) void open(path);
  };

  const parentPath = folders?.parentPath;
  const recent = (folders?.recentPaths ?? []).filter((path) => path !== rootPath);

  return (
    <div className="folder">
      <button
        type="button"
        className="folder__button"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title={rootPath ?? undefined}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
      >
        <b>{rootPath ? shortPath(rootPath) : 'Projects'}</b>
        <ChevronRight size={13} className="chevron" aria-hidden="true" />
      </button>
      <span className={`connection is-${connection}`} role="status">
        {CONNECTION_NAMES[connection]}
      </span>
      {isOpen && (
        <>
          <button type="button" className="folder__scrim" aria-label="Close menu" onClick={close} />
          <div
            className="folder__menu"
            role="dialog"
            aria-label="Projects folder"
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              close();
            }}
          >
            <form onSubmit={submit}>
              <label htmlFor="folder-path">Projects folder</label>
              <span className="folder__path">
                <input
                  id="folder-path"
                  ref={(input) => input?.focus()}
                  value={draft ?? rootPath ?? ''}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button type="submit" className="primary-button" disabled={isBusy}>
                  {isBusy ? 'Reading' : 'Open'}
                </button>
              </span>
            </form>
            {error && (
              <p className="folder__error" role="alert">
                {error}
              </p>
            )}
            {parentPath && (
              <button
                type="button"
                className="menu-item"
                disabled={isBusy}
                onClick={() => void open(parentPath)}
              >
                <ArrowUp size={14} aria-hidden="true" />
                Up to {shortPath(parentPath)}
              </button>
            )}
            <button type="button" className="menu-item" disabled={isBusy} onClick={onSync}>
              <RefreshCw size={14} aria-hidden="true" className={isBusy ? 'is-spinning' : ''} />
              Read all projects again
            </button>
            {recent.length > 0 && <h2>Recent folders</h2>}
            {recent.map((path) => (
              <button
                key={path}
                type="button"
                className="menu-item"
                disabled={isBusy}
                title={path}
                onClick={() => void open(path)}
              >
                <Folder size={14} aria-hidden="true" />
                <span>{shortPath(path)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
