import type { WorkspaceNavigationState, WorkspaceSnapshot } from '@beads-viz/shared';
import { type FormEvent, useState } from 'react';
import type { HintLens } from '../adapters/graph-canvas-adapter.js';
import {
  Activity,
  ArrowLeft,
  ArrowUp,
  Bot,
  Compass,
  FolderOpen,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
  Zap
} from '../adapters/icon-adapter.js';
import type { ConnectionState } from '../adapters/realtime-client-adapter.js';

export interface TopBlueprintBarProps {
  snapshot: WorkspaceSnapshot | null;
  navigation: WorkspaceNavigationState | null;
  canGoBack: boolean;
  connection: ConnectionState;
  lens: HintLens;
  searchQuery: string;
  statusFilter: string;
  visibleProjectIds: ReadonlySet<string>;
  chatOpen: boolean;
  isSwitching: boolean;
  onSwitchWorkspace: (rootPath: string) => void;
  onNavigateUp: () => void;
  onNavigateBack: () => void;
  onRefresh: () => void;
  onChangeLens: (lens: HintLens) => void;
  onChangeSearch: (q: string) => void;
  onChangeStatusFilter: (status: string) => void;
  onToggleProject: (projectId: string) => void;
  onExpandAll: () => void;
  onCollapseEpics: () => void;
  onToggleChat: () => void;
}

export function TopBlueprintBar(props: TopBlueprintBarProps) {
  const {
    snapshot,
    navigation,
    canGoBack,
    connection,
    lens,
    searchQuery,
    statusFilter,
    visibleProjectIds,
    chatOpen,
    isSwitching,
    onSwitchWorkspace,
    onNavigateUp,
    onNavigateBack,
    onRefresh,
    onChangeLens,
    onChangeSearch,
    onChangeStatusFilter,
    onToggleProject,
    onExpandAll,
    onCollapseEpics,
    onToggleChat
  } = props;

  const [pathInput, setPathInput] = useState(snapshot?.rootPath ?? '');
  const [prevRoot, setPrevRoot] = useState(snapshot?.rootPath ?? '');
  if ((snapshot?.rootPath ?? '') !== prevRoot) {
    setPrevRoot(snapshot?.rootPath ?? '');
    setPathInput(snapshot?.rootPath ?? '');
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pathInput.trim()) {
      onSwitchWorkspace(pathInput.trim());
    }
  };

  return (
    <>
      <header className="top-bar">
        <div className="top-bar__brand">
          <div className="brand-mark">
            <Compass size={17} />
            <span>Beads Visualizer</span>
          </div>
          <form className="workspace-form" onSubmit={handleSubmit}>
            <button
              type="button"
              className="bp-key"
              disabled={!canGoBack || isSwitching}
              onClick={onNavigateBack}
              title="Go back to previous location"
              aria-label="Go back to previous location"
            >
              <ArrowLeft size={13} />
            </button>
            <button
              type="button"
              className="bp-key"
              disabled={!navigation?.parentPath || isSwitching}
              onClick={onNavigateUp}
              title={
                navigation?.parentPath
                  ? `Go up to ${navigation.parentPath} to view parent folder`
                  : 'Already at filesystem root'
              }
            >
              <ArrowUp size={13} />
              <span>Up</span>
            </button>
            <FolderOpen size={14} className="bp-icon-muted" />
            <input
              type="text"
              className="bp-input bp-input--mono"
              aria-label="Project or workspace folder path"
              placeholder="/path/to/project-or-workspace"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
            />
            <button type="submit" className="bp-key" disabled={isSwitching}>
              {isSwitching ? 'Scanning' : 'Load'}
            </button>
          </form>
        </div>

        <div className="top-bar__actions">
          <span
            className={`conn-status ${connection === 'live' ? 'is-live' : connection === 'offline' ? 'is-offline' : ''}`}
            role="status"
          >
            {connection === 'live' ? <Wifi size={13} /> : <WifiOff size={13} />}
            <span>{connection === 'live' ? 'Live stream' : connection}</span>
          </span>

          <button type="button" className="bp-key" onClick={onExpandAll} title="Expand all frames">
            <Maximize2 size={13} />
            <span>Expand</span>
          </button>

          <button
            type="button"
            className="bp-key"
            onClick={onCollapseEpics}
            title="Collapse epics to macro view"
          >
            <Minimize2 size={13} />
            <span>Macro</span>
          </button>

          <button type="button" className="bp-key" onClick={onRefresh} title="Force sync now">
            <RefreshCw size={13} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            className={`bp-key ${chatOpen ? 'bp-key--primary' : ''}`}
            onClick={onToggleChat}
          >
            <MessageSquare size={14} />
            <span>Agent chat</span>
          </button>
        </div>
      </header>

      {navigation && (
        <nav className="path-nav-bar" aria-label="Directory path navigation">
          <div className="breadcrumb-trail">
            {navigation.breadcrumbs.map((crumb, idx) => {
              const isCurrent = idx === navigation.breadcrumbs.length - 1;
              return (
                <span key={crumb.path} className="breadcrumb-item">
                  {idx > 1 && <span className="breadcrumb-sep">/</span>}
                  <button
                    type="button"
                    className={`breadcrumb-seg${isCurrent ? ' is-current' : ''}`}
                    disabled={isCurrent || isSwitching}
                    onClick={() => onSwitchWorkspace(crumb.path)}
                    title={`Open ${crumb.path}`}
                  >
                    {crumb.label}
                  </button>
                </span>
              );
            })}
          </div>

          {navigation.recentPaths.length > 1 && (
            <select
              className="bp-select"
              aria-label="Recent workspaces"
              value={navigation.currentPath}
              onChange={(e) => {
                if (e.target.value && e.target.value !== navigation.currentPath) {
                  onSwitchWorkspace(e.target.value);
                }
              }}
            >
              {navigation.recentPaths.map((p) => (
                <option key={p} value={p}>
                  Recent: {p}
                </option>
              ))}
            </select>
          )}
        </nav>
      )}

      <div className="lens-bar">
        <div className="lens-bar__group">
          <fieldset className="bp-tray" aria-label="Visual hint lenses">
            <button
              type="button"
              className={`bp-tray__btn${lens === 'overview' ? ' is-active' : ''}`}
              onClick={() => onChangeLens('overview')}
            >
              <Layers size={12} />
              <span>Overview hints</span>
            </button>
            <button
              type="button"
              className={`bp-tray__btn${lens === 'live-agents' ? ' is-active' : ''}`}
              onClick={() => onChangeLens('live-agents')}
            >
              <Bot size={12} />
              <span>Live agents</span>
            </button>
            <button
              type="button"
              className={`bp-tray__btn${lens === 'critical-path' ? ' is-active' : ''}`}
              onClick={() => onChangeLens('critical-path')}
            >
              <Activity size={12} />
              <span>Critical path</span>
            </button>
            <button
              type="button"
              className={`bp-tray__btn${lens === 'ready-frontier' ? ' is-active' : ''}`}
              onClick={() => onChangeLens('ready-frontier')}
            >
              <Zap size={12} />
              <span>Ready frontier</span>
            </button>
          </fieldset>

          <div className="workspace-form">
            <Search size={13} className="bp-icon-muted" />
            <input
              type="search"
              className="bp-input"
              aria-label="Filter tasks by id, title, assignee, or label"
              placeholder="Filter id, title, assignee"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
            />
          </div>

          <select
            className="bp-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => onChangeStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Open and active</option>
            <option value="in_progress">In progress</option>
            <option value="ready">Ready frontier</option>
            <option value="blocked">Blocked</option>
            <option value="done">Closed</option>
          </select>

          {snapshot && snapshot.projects.length > 1 && (
            <fieldset className="bp-tray" aria-label="Project visibility">
              {snapshot.projects.map((p) => {
                const active = visibleProjectIds.size === 0 || visibleProjectIds.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`bp-tray__btn${active ? ' is-active' : ''}`}
                    onClick={() => onToggleProject(p.id)}
                  >
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </fieldset>
          )}
        </div>

        {snapshot && (
          <section className="summary-strip" aria-label="Workspace telemetry">
            <span className="summary-stat">
              <strong className="num">{snapshot.summary.projectCount}</strong>
              <span>{snapshot.summary.projectCount === 1 ? 'project' : 'projects'}</span>
            </span>
            <span className="summary-stat summary-stat--accent">
              <strong className="num">{snapshot.summary.inProgressCount}</strong>
              <span>running</span>
            </span>
            <span className="summary-stat">
              <strong className="num">{snapshot.summary.readyCount}</strong>
              <span>ready</span>
            </span>
            <span
              className={`summary-stat${snapshot.summary.blockedCount > 0 ? ' summary-stat--risk' : ''}`}
            >
              <strong className="num">{snapshot.summary.blockedCount}</strong>
              <span>blocked</span>
            </span>
            <span className="summary-stat">
              <strong className="num">
                {snapshot.summary.doneCount}/{snapshot.summary.totalCount}
              </strong>
              <span>done</span>
            </span>
            <span className="summary-stat">
              <strong className="num">{snapshot.summary.criticalPathLength}</strong>
              <span>critical depth</span>
            </span>
          </section>
        )}
      </div>
    </>
  );
}
