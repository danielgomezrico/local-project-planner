import {
  buildBoard,
  buildChains,
  buildOutline,
  buildProjectProgress,
  buildTicketIndex,
  countStates,
  isContainer,
  type JumpResult,
  type Page,
  type ProjectView,
  projectTickets,
  projectTitle,
  type ServiceContainer,
  type WorkspaceSnapshot
} from '@local-project-planner/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityList } from './components/ActivityList.js';
import { AgentChatWorkbench } from './components/AgentChatWorkbench.js';
import { DependencyChains } from './components/DependencyChains.js';
import { FolderForm } from './components/FolderForm.js';
import { FolderMenu, shortPath } from './components/FolderMenu.js';
import { JumpPalette } from './components/JumpPalette.js';
import { type PanelTab, ProjectHeader } from './components/ProjectHeader.js';
import { ProjectHome } from './components/ProjectHome.js';
import { ProjectList } from './components/ProjectList.js';
import { ProjectOrderSelect, ProjectOrderTools } from './components/ProjectOrderChoice.js';
import { ProjectOverview } from './components/ProjectOverview.js';
import { ProjectStandard } from './components/ProjectStandard.js';
import { SidePanel } from './components/SidePanel.js';
import { TicketBoard } from './components/TicketBoard.js';
import { TicketDetails } from './components/TicketDetails.js';
import { TicketOutline } from './components/TicketOutline.js';
import { TicketTools } from './components/TicketTools.js';
import { useAddress } from './use-address.js';
import { useAgentChat } from './use-agent-chat.js';
import { useProjectOrder } from './use-project-order.js';
import { useTicketOptions } from './use-ticket-options.js';
import { useWorkspace } from './use-workspace.js';
import {
  createAppContainer,
  PREFERENCE_STORE_TOKEN,
  REALTIME_CLIENT_TOKEN
} from './wiring/app-container.js';

function openedProject(page: Page, snapshot: WorkspaceSnapshot | null): string | null {
  if (page.name === 'project') return page.projectId;
  return snapshot?.mode === 'single' ? (snapshot.projects[0]?.id ?? null) : null;
}

function ticketElement(uid: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`main [data-uid="${CSS.escape(uid)}"]`);
}

export function App({ container }: { container?: ServiceContainer } = {}) {
  const services = useMemo(() => container ?? createAppContainer(), [container]);
  const client = useMemo(() => services.resolve(REALTIME_CLIENT_TOKEN), [services]);
  const chat = useAgentChat(client);
  const workspace = useWorkspace(client, chat.receive);
  const { snapshot, changedUids, loadError } = workspace;
  const [page, navigate] = useAddress();
  const [order, changeOrder] = useProjectOrder(services.resolve(PREFERENCE_STORE_TOKEN));

  const index = useMemo(() => snapshot && buildTicketIndex(snapshot), [snapshot]);
  const projectId = openedProject(page, snapshot);
  const hasNoProjects = index?.projects.size === 0;
  const isHome = hasNoProjects || (page.name === 'home' && !projectId);
  const view = page.name === 'project' ? page.view : 'overview';
  const ticketUid = page.name === 'project' ? page.ticketUid : undefined;
  const ticket = ticketUid ? index?.byUid.get(ticketUid) : undefined;
  const project = projectId ? index?.projects.get(projectId) : undefined;
  const options = useTicketOptions(index, projectId);

  const [chosenTab, setChosenTab] = useState<PanelTab | null>(null);
  const [isJumping, setIsJumping] = useState(false);
  const [showProjects, setShowProjects] = useState(false);
  const [revealed, setRevealed] = useState<{ uid: string } | null>(null);
  const focusBeforeJump = useRef<Element | null>(null);
  const panelTab = chosenTab ?? (ticketUid ? 'details' : null);

  useEffect(() => {
    if (!revealed) return;
    const element = ticketElement(revealed.uid);
    element?.scrollIntoView({ block: 'center', inline: 'center' });
    element?.focus({ preventScroll: true });
  }, [revealed]);

  const goTo = useCallback(
    (change: { projectId?: string; view?: ProjectView; ticketUid?: string }) => {
      const next = { projectId, view, ticketUid, ...change };
      if (next.projectId) navigate({ name: 'project', ...next, projectId: next.projectId });
    },
    [navigate, projectId, view, ticketUid]
  );

  const openProject = (nextId: string) => {
    if (chosenTab === 'details') setChosenTab(null);
    setShowProjects(false);
    goTo({ projectId: nextId, ticketUid: undefined });
  };

  const openHome = () => {
    setChosenTab(null);
    setShowProjects(false);
    navigate({ name: 'home' });
  };

  const openTicket = (uid: string) => {
    setChosenTab(null);
    goTo({ ticketUid: uid });
  };

  const jumpTo = (uid: string) => {
    const item = index?.byUid.get(uid);
    if (!index || !item) return;
    const isInView = {
      overview: false,
      outline: true,
      board: !isContainer(item),
      dependencies: index.waitsFor.has(uid) || index.unblocks.has(uid)
    }[view];
    const isHere = item.projectId === projectId && isInView;
    options.reveal(item);
    setChosenTab(null);
    setShowProjects(false);
    goTo({ projectId: item.projectId, view: isHere ? view : 'outline', ticketUid: uid });
    setRevealed({ uid });
  };

  const firstTicket = useRef(ticketUid);
  useEffect(() => {
    const item = firstTicket.current && index?.byUid.get(firstTicket.current);
    if (!index) return;
    firstTicket.current = undefined;
    if (!item) return;
    options.reveal(item);
    setRevealed({ uid: item.uid });
  }, [index, options.reveal]);

  const closePanel = useCallback(() => {
    setChosenTab(null);
    goTo({ ticketUid: undefined });
    if (ticketUid) ticketElement(ticketUid)?.focus({ preventScroll: true });
  }, [goTo, ticketUid]);

  const openJump = useCallback(() => {
    focusBeforeJump.current = document.activeElement;
    setIsJumping(true);
  }, []);

  const closeJump = () => {
    setIsJumping(false);
    if (focusBeforeJump.current instanceof HTMLElement) focusBeforeJump.current.focus();
  };

  const pickJump = (result: JumpResult) => {
    setIsJumping(false);
    if (result.kind === 'project') openProject(result.project.id);
    else jumpTo(result.item.uid);
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openJump();
      } else if (event.key === 'Escape' && showProjects) {
        setShowProjects(false);
      } else if (event.key === 'Escape' && panelTab) {
        closePanel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [closePanel, openJump, panelTab, showProjects]);

  const folders = snapshot?.folders ?? [];
  const folderPaths = folders.map((folder) => folder.path);
  const folderNames = folderPaths.map(shortPath).join(', ');
  const folderForm = (takesFocus: boolean) => (
    <FolderForm
      isBusy={workspace.isBusy}
      takesFocus={takesFocus}
      onAdd={(path) => workspace.setFolders([...folderPaths, path])}
    />
  );

  const counts = useMemo(
    () => (index && project ? countStates(projectTickets(index, project.id)) : null),
    [index, project]
  );
  const chains = useMemo(
    () => (index && project ? buildChains(index, project.id) : null),
    [index, project]
  );
  const context = snapshot?.items.filter((item) => chat.contextUids.has(item.uid)) ?? [];
  const hasItems = Boolean(index && projectId && index.itemsByProject.has(projectId));

  const headerName = () => {
    if (hasNoProjects) return 'No projects yet';
    if (isHome) return 'All projects';
    return project ? projectTitle(project) : (projectId ?? '');
  };

  const content = () => {
    if (!index) {
      return loadError ? (
        <>
          <LoadFailure reason={loadError} onRetry={workspace.sync} />
          <ProjectStandard />
        </>
      ) : (
        <Loading />
      );
    }
    if (hasNoProjects) {
      return (
        <ProjectStandard
          emptyFolders={folders.map(({ path, isReadable }) => ({
            name: shortPath(path),
            isReadable
          }))}
          folderForm={folderForm(false)}
        />
      );
    }
    if (isHome) return <ProjectHome index={index} order={order} onOpenProject={openProject} />;
    if (!projectId || !project || !counts || !chains) {
      return (
        <Empty title="This project is not here">
          It is not in {folderNames}. Choose a project from the list.
        </Empty>
      );
    }
    if (view === 'overview') {
      return (
        <ProjectOverview
          project={project}
          progress={buildProjectProgress(index, projectId)}
          onOpenEpic={jumpTo}
        />
      );
    }
    if (!hasItems) {
      return project.error ? (
        <LoadFailure reason={project.error} onRetry={workspace.sync} />
      ) : (
        <Empty title="No tickets yet">
          Create the first one with <code>bd create</code>. It appears here by itself.
        </Empty>
      );
    }
    if (view === 'dependencies') {
      return chains.linkedCount === 0 ? (
        <Empty title="No dependencies in this project">
          Tickets that block each other appear here. The outline has all tickets.
        </Empty>
      ) : (
        <DependencyChains
          chains={chains}
          selectedUid={ticketUid}
          changedUids={changedUids}
          onOpenTicket={openTicket}
        />
      );
    }
    if (view === 'board') {
      return (
        <TicketBoard
          index={index}
          board={buildBoard(index, projectId, options.filter)}
          counts={counts}
          byEpic={options.byEpic}
          selectedUid={ticketUid}
          onOpenTicket={openTicket}
        />
      );
    }
    const outline = buildOutline(index, projectId, options.filter);
    if (outline.groups.length + outline.loose.length === 0) {
      const isFiltered = options.filter.state !== 'open' || options.filter.query.trim() !== '';
      return isFiltered ? (
        <Empty title="No ticket matches">
          <button
            type="button"
            className="link-button"
            onClick={() => options.changeFilter({ state: 'open', query: '' })}
          >
            Clear the filters
          </button>
        </Empty>
      ) : (
        <Empty title="Everything here is closed">
          <button type="button" className="link-button" onClick={options.toggleClosed}>
            Show {outline.hiddenCount} closed
          </button>
        </Empty>
      );
    }
    return (
      <TicketOutline
        index={index}
        projectId={projectId}
        outline={outline}
        collapsed={options.collapsed}
        selectedUid={ticketUid}
        changedUids={changedUids}
        onToggle={options.toggleGroup}
        onOpenTicket={openTicket}
      />
    );
  };

  const details =
    index && ticket ? (
      <TicketDetails
        index={index}
        item={ticket}
        isInChat={chat.contextUids.has(ticket.uid)}
        onToggleChat={() => chat.toggleContext(ticket.uid)}
        onJump={jumpTo}
      />
    ) : (
      <p className="panel__hint">
        {ticketUid && index
          ? 'This ticket is not in the project now.'
          : 'Pick a ticket to read it.'}
      </p>
    );

  return (
    <div className={`app${panelTab ? ' has-panel' : ''}${showProjects ? ' shows-projects' : ''}`}>
      <ProjectList
        index={index}
        currentProjectId={projectId}
        isHome={isHome}
        order={order}
        orderChoice={<ProjectOrderSelect order={order} onChangeOrder={changeOrder} />}
        onOpenHome={openHome}
        onOpenProject={openProject}
        onJump={openJump}
        folderMenu={
          <FolderMenu
            snapshot={snapshot}
            connection={workspace.connection}
            isBusy={workspace.isBusy}
            folderForm={folderForm(true)}
            onRemoveFolder={(path) =>
              workspace.setFolders(folderPaths.filter((known) => known !== path))
            }
            onSync={() => void workspace.sync()}
          />
        }
      />
      <button
        type="button"
        className="projects-scrim"
        aria-label="Close projects"
        onClick={() => setShowProjects(false)}
      />
      <main>
        <ProjectHeader
          name={headerName()}
          project={project}
          counts={hasItems ? counts : null}
          view={isHome ? null : view}
          linkedCount={chains?.linkedCount ?? 0}
          panelTab={panelTab}
          contextCount={context.length}
          onChangeView={(next) => goTo({ view: next })}
          onTogglePanel={(tab) => (panelTab === tab ? closePanel() : setChosenTab(tab))}
          onOpenProjects={() => setShowProjects(true)}
        />
        {isHome && index && !hasNoProjects && (
          <ProjectOrderTools order={order} onChangeOrder={changeOrder} />
        )}
        {hasItems && counts && (view === 'outline' || view === 'board') && (
          <TicketTools
            view={view}
            counts={counts}
            filter={options.filter}
            hasCollapsed={options.hasCollapsed}
            byEpic={options.byEpic}
            onChangeFilter={options.changeFilter}
            onToggleClosed={options.toggleClosed}
            onToggleByEpic={options.toggleByEpic}
            onCollapseAll={options.collapseAll}
            onExpandAll={options.expandAll}
          />
        )}
        <div key={`${projectId} ${view}`} className="view">
          {content()}
        </div>
      </main>
      <SidePanel
        current={panelTab}
        onChangeTab={setChosenTab}
        onClose={closePanel}
        tabs={[
          { id: 'details', name: 'Details', content: details },
          {
            id: 'chat',
            name: 'Agent chat',
            content: (
              <AgentChatWorkbench
                context={context}
                sessions={workspace.sessions}
                availability={workspace.availability}
                turns={chat.turns}
                activeTurnId={chat.activeTurnId}
                onRemoveSelectedUid={chat.toggleContext}
                onClearContext={chat.clearContext}
                onRefreshSessions={() => void workspace.refreshSessions()}
                onSendTurn={(params) => void chat.send(params, context)}
                onCancelTurn={chat.cancel}
              />
            )
          },
          {
            id: 'activity',
            name: 'Activity',
            content: (
              <ActivityList
                events={workspace.events}
                canOpen={(uid) => Boolean(index?.byUid.has(uid))}
                onJump={jumpTo}
              />
            )
          }
        ]}
      />
      {isJumping && index && (
        <JumpPalette
          index={index}
          currentProjectId={projectId}
          onPick={pickJump}
          onClose={closeJump}
        />
      )}
    </div>
  );
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}

function LoadFailure({ reason, onRetry }: { reason: string; onRetry: () => Promise<void> }) {
  return (
    <div className="empty" role="alert">
      <h2>The tickets cannot be read</h2>
      <p>{reason}</p>
      <button type="button" className="primary-button" onClick={() => void onRetry()}>
        Try again
      </button>
    </div>
  );
}

function Loading() {
  return (
    <div aria-busy="true">
      <p className="chains__note">Reading your projects</p>
      {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((key) => (
        <div key={key} className="skeleton skeleton--row" />
      ))}
    </div>
  );
}
