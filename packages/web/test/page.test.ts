// @vitest-environment happy-dom
import { emptyVisualHints, type WorkItemNode } from '@beads-viz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceMother } from '../../shared/test/mothers/workspace-mother.js';
import { PageRobot } from './robots/page-robot.js';

const open: PageRobot[] = [];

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

const started = { status: 'in_progress', statusCategory: 'wip' } as const;

async function subject(address = '/#project=alpha') {
  const page = await PageRobot.open(workspace(), address);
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

  it('returns to the last project when the address names none', async () => {
    const first = await subject('/#project=beta');
    await first.close();
    open.pop();
    const page = await subject('/');
    expect(page.openProjectName).toBe('beta');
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
