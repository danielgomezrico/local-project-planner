// @vitest-environment happy-dom
import { emptyVisualHints, type ProjectProfile, type WorkItemNode } from '@beads-viz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceMother } from '../../shared/test/mothers/workspace-mother.js';
import { PageRobot } from './robots/page-robot.js';

const open: PageRobot[] = [];

const details: ProjectProfile = {
  name: 'Alpha shop',
  status: 'prod',
  platforms: { ios: 'wip' },
  deployments: [
    { name: 'Web', url: 'https://alpha.example/' },
    { name: 'Staging', url: 'https://staging.alpha.example/' }
  ]
};

function planned() {
  const { projects, items } = workspace();
  return WorkspaceMother.snapshot({
    projects: [
      { ...projects[0], profile: details },
      { ...projects[1], profileError: 'status: Required' },
      projects[2],
      WorkspaceMother.project({
        id: 'tea',
        name: 'tea',
        profile: { name: 'Tea clock', status: 'idea' }
      }),
      WorkspaceMother.project({ id: 'copy', name: 'copy', worktreeOf: 'alpha' })
    ],
    items: [
      ...items,
      WorkspaceMother.item({
        id: 'a-9',
        kind: 'epic',
        title: 'Old site',
        status: 'closed',
        statusCategory: 'done'
      })
    ]
  });
}

function workspace(change: Partial<WorkItemNode> = {}) {
  const ready = { ...emptyVisualHints(), isReadyFrontier: true };
  const item = (overrides: Partial<WorkItemNode>) => WorkspaceMother.item(overrides);
  return WorkspaceMother.snapshot({
    projects: [
      WorkspaceMother.project(),
      WorkspaceMother.project({ id: 'beta', name: 'beta' }),
      WorkspaceMother.project({ id: 'broken', name: 'broken', error: 'bd was stopped' })
    ],
    items: [
      item({ id: 'a-1', kind: 'epic', title: 'Checkout' }),
      item({ id: 'a-1.1', title: 'Pay by card', parentUid: 'alpha:a-1', hints: ready, ...change }),
      item({ id: 'a-1.2', title: 'Refunds', parentUid: 'alpha:a-1', statusCategory: 'blocked' }),
      item({ id: 'a-2', kind: 'epic', title: 'Reports' }),
      item({ id: 'a-2.1', title: 'Monthly total', parentUid: 'alpha:a-2', hints: ready }),
      item({ id: 'a-3', title: 'Old logo', status: 'closed', statusCategory: 'done' }),
      item({ id: 'b-1', projectId: 'beta', title: 'Ship beta', hints: ready })
    ],
    edges: [WorkspaceMother.edge('alpha:a-1.1', 'alpha:a-1.2')]
  });
}

function committed(days: Record<string, string>) {
  const { projects, ...rest } = workspace();
  return WorkspaceMother.snapshot({
    ...rest,
    projects: projects.map((project) => ({
      ...project,
      lastCommitAt: days[project.id] && `${days[project.id]}T10:00:00.000Z`
    }))
  });
}

const started = { status: 'in_progress', statusCategory: 'wip' } as const;

async function subject(address = '/#project=alpha&view=outline', snapshot = workspace()) {
  const page = await PageRobot.open(snapshot, address);
  open.push(page);
  return page;
}

describe('the page of one project', () => {
  beforeEach(() => {
    Element.prototype.animate ??= vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(async () => {
    for (const page of open.splice(0)) await page.close();
    window.localStorage.clear();
  });

  it('never moves the view on a live update: scroll, focus and folded epics stay', async () => {
    const page = await subject();
    await page.clickTicket('alpha:a-2');
    await page.pressKey('ArrowLeft');
    await page.clickTicket('alpha:a-1.1');
    const view = page.view;
    view.scrollTop = 180;
    vi.mocked(Element.prototype.scrollIntoView).mockClear();

    await page.receiveUpdate(workspace(started), [
      {
        id: 'e1',
        kind: 'task.started',
        timestamp: '2026-12-31T10:00:00Z',
        projectId: 'alpha',
        projectName: 'alpha',
        itemUid: 'alpha:a-1.1',
        summary: 'started'
      }
    ]);

    expect(page.ticket('alpha:a-1.1').dataset.state).toBe('running');
    expect(page.view).toBe(view);
    expect(view.scrollTop).toBe(180);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(page.focusedTicket).toBe('alpha:a-1.1');
    expect(page.panelTitle).toBe('Pay by card');
    expect(page.shownTickets()).not.toContain('alpha:a-2.1');
  });

  it('moves a board card to its new column and keeps the focus on it', async () => {
    const page = await subject('/#project=alpha&view=board');
    expect(page.columnOf('alpha:a-1.1')).toBe('Ready');
    await page.clickTicket('alpha:a-1.1');

    await page.receiveUpdate(workspace(started));

    expect(page.columnOf('alpha:a-1.1')).toBe('Running');
    expect(page.focusedTicket).toBe('alpha:a-1.1');
  });

  it('keeps project, view and ticket in the address, and Back returns to them', async () => {
    const page = await subject();
    await page.clickTicket('alpha:a-1.2');
    await page.clickProject('beta');
    expect(page.openProjectName).toBe('beta');
    expect(page.panelTitle).toBeNull();

    await page.goBack();

    expect(page.openProjectName).toBe('alpha');
    expect(page.panelTitle).toBe('Refunds');
    expect(page.address).toContain('view=outline');
  });

  it('lists the project with the newest commit first, and follows a new commit', async () => {
    const page = await subject('/', committed({ beta: '2026-12-31', alpha: '2026-12-30' }));
    expect(page.homeGroups()).toEqual({ 'By last commit': ['beta', 'alpha', 'broken'] });
    expect(page.listedProjects()).toEqual(['beta', 'alpha']);

    await page.receiveUpdate(committed({ beta: '2026-12-30', alpha: '2026-12-31' }));

    expect(page.homeGroups()).toEqual({ 'By last commit': ['alpha', 'beta', 'broken'] });
    expect(page.listedProjects()).toEqual(['alpha', 'beta']);
  });

  it('sorts both lists by the chosen order and remembers it', async () => {
    const snapshot = committed({ beta: '2026-12-31' });
    const page = await subject('/', snapshot);

    await page.clickButton('Open tickets');
    expect(page.homeGroups()).toEqual({ 'By open tickets': ['alpha', 'beta', 'broken'] });
    expect(page.listedProjects()).toEqual(['alpha', 'beta']);
    await page.chooseInSidebar('last-commit');
    expect(page.listedProjects()).toEqual(['beta', 'alpha']);
    await page.chooseInSidebar('name');

    const later = await subject('/', snapshot);
    expect(later.homeGroups()).toEqual({ 'By name': ['alpha', 'beta', 'broken'] });
  });

  it('lists all projects by status when that order is chosen', async () => {
    const page = await subject('/', planned());

    expect(page.openProjectName).toBe('All projects');
    await page.clickButton('Status');
    expect(page.homeGroups()).toEqual({
      Prod: ['alpha'],
      Idea: ['tea'],
      'No status yet': ['beta', 'broken']
    });
    expect(page.linksInView()).toEqual([
      'https://alpha.example/',
      'https://staging.alpha.example/'
    ]);
    expect(page.view.textContent).toContain('project.yaml is wrong. status: Required');

    await page.clickButton('Alpha shop');
    expect(page.address).toContain('project=alpha&view=overview');
    await page.goBack();
    expect(page.openProjectName).toBe('All projects');
  });

  it('opens the only project when the folder is one project', async () => {
    const page = await subject('/', WorkspaceMother.snapshot());
    expect(page.openProjectName).toBe('alpha');
  });

  it('shows the details and the epics of a project, and opens an epic in the outline', async () => {
    const page = await subject('/#project=alpha', planned());

    expect(page.openProjectName).toBe('Alpha shop');
    expect(page.view.textContent).toContain('25% implemented');
    expect(page.epics()).toEqual(['alpha:a-1', 'alpha:a-2']);
    await page.clickButton('1 finished epic');
    expect(page.epics()).toContain('alpha:a-9');

    await page.clickEpic('alpha:a-2');
    expect(page.address).toContain('view=outline');
    expect(page.focusedTicket).toBe('alpha:a-2');
    expect(page.shownTickets()).toContain('alpha:a-2.1');
  });

  it('shows an idea that has no tickets', async () => {
    const page = await subject('/#project=tea', planned());
    expect(page.openProjectName).toBe('Tea clock');
    expect(page.view.textContent).toContain('No tickets yet');
  });

  it('jumps with the keyboard to a closed ticket of another project and shows it', async () => {
    const page = await subject('/#project=beta&view=board');
    await page.pressKey('k', { metaKey: true });
    await page.typeInJump('old logo');
    await page.pressKey('Enter');

    expect(page.openProjectName).toBe('alpha');
    expect(page.shownTickets()).toContain('alpha:a-3');
    expect(page.focusedTicket).toBe('alpha:a-3');
    expect(page.panelTitle).toBe('Old logo');
  });

  it('walks the outline with the arrow keys and closes the panel with Escape', async () => {
    const page = await subject();
    await page.clickTicket('alpha:a-1');
    await page.pressKey('ArrowDown');
    expect(page.focusedTicket).toBe('alpha:a-1.1');
    await page.pressKey('Enter');
    expect(page.panelTitle).toBe('Pay by card');
    await page.pressKey('Escape');
    expect(page.panelTitle).toBeNull();
    expect(page.focusedTicket).toBe('alpha:a-1.1');
    await page.pressKey('ArrowLeft');
    expect(page.focusedTicket).toBe('alpha:a-1');
  });

  it('draws the dependencies of the project from left to right', async () => {
    const page = await subject('/#project=alpha&view=dependencies');
    expect(page.shownTickets()).toEqual(['alpha:a-1.1', 'alpha:a-1.2']);
    expect(page.ticket('alpha:a-1.2').style.left).toBe('268px');
  });
});
