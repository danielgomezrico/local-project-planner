import type { WorkspaceSnapshot } from '@local-project-planner/shared';
import { type ReactNode, useRef, useState } from 'react';
import { AlertTriangle, ChevronRight, Folder, RefreshCw, X } from '../adapters/icon-adapter.js';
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

function countProjects({ folders, projects }: WorkspaceSnapshot): Map<string, number> {
  const counts = new Map(folders.map(({ path }) => [path, 0]));
  for (const project of projects.filter(({ worktreeOf }) => !worktreeOf)) {
    const home = folders.find(({ path }) => `${project.path}/`.startsWith(`${path}/`));
    if (home) counts.set(home.path, (counts.get(home.path) ?? 0) + 1);
  }
  return counts;
}

export interface FolderMenuProps {
  snapshot: WorkspaceSnapshot | null;
  connection: ConnectionState;
  isBusy: boolean;
  folderForm: ReactNode;
  onRemoveFolder: (path: string) => Promise<string | null>;
  onSync: () => void;
}

export function FolderMenu(props: FolderMenuProps) {
  const { snapshot, connection, isBusy, folderForm, onRemoveFolder, onSync } = props;
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const folders = snapshot?.folders ?? [];
  const counts = snapshot && countProjects(snapshot);
  const unreadable = folders.filter(({ isReadable }) => !isReadable).length;

  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  const remove = async (path: string) => {
    setError(await onRemoveFolder(path));
    menuRef.current?.focus();
  };
  const name = () => {
    if (folders.length === 0) return 'Projects';
    return folders.length === 1 ? shortPath(folders[0].path) : `${folders.length} folders`;
  };

  return (
    <div className="folder">
      <button
        type="button"
        className="folder__button"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title={folders.map(({ path }) => path).join('\n') || undefined}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
      >
        <b>{name()}</b>
        {unreadable > 0 && (
          <span className="folder__warning" role="img" aria-label="A folder cannot be read">
            <AlertTriangle size={13} aria-hidden="true" />
          </span>
        )}
        <ChevronRight size={13} className="chevron" aria-hidden="true" />
      </button>
      <span className={`connection is-${connection}`} role="status">
        {CONNECTION_NAMES[connection]}
      </span>
      {isOpen && (
        <>
          <button type="button" className="folder__scrim" aria-label="Close menu" onClick={close} />
          <div
            ref={menuRef}
            className="folder__menu"
            role="dialog"
            aria-label="Folders with projects"
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              close();
            }}
          >
            <h2>Your projects are in</h2>
            <ul className="folder__list">
              {folders.map(({ path, isReadable }) => (
                <li key={path} data-folder={path} title={path}>
                  <Folder size={14} aria-hidden="true" />
                  <span>{shortPath(path)}</span>
                  {isReadable ? (
                    <small>{counts?.get(path)}</small>
                  ) : (
                    <small className="is-warning">cannot be read</small>
                  )}
                  {folders.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${shortPath(path)}`}
                      disabled={isBusy}
                      onClick={() => void remove(path)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {error && (
              <p className="folder-form__error" role="alert">
                {error}
              </p>
            )}
            {folderForm}
            <button type="button" className="menu-item" disabled={isBusy} onClick={onSync}>
              <RefreshCw size={14} aria-hidden="true" className={isBusy ? 'is-spinning' : ''} />
              Read all projects again
            </button>
          </div>
        </>
      )}
    </div>
  );
}
