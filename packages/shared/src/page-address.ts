export const PROJECT_VIEWS = ['overview', 'outline', 'board', 'dependencies'] as const;
export type ProjectView = (typeof PROJECT_VIEWS)[number];

export type Page =
  { name: 'home' } | { name: 'project'; projectId: string; view: ProjectView; ticketUid?: string };

export function parseAddress(hash: string): Page {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const projectId = params.get('project');
  if (!projectId) return { name: 'home' };
  const view = PROJECT_VIEWS.find((known) => known === params.get('view')) ?? 'overview';
  const ticketUid = params.get('ticket');
  return { name: 'project', projectId, view, ...(ticketUid ? { ticketUid } : {}) };
}

export function formatAddress(page: Page): string {
  if (page.name === 'home') return '';
  const params = new URLSearchParams({ project: page.projectId, view: page.view });
  if (page.ticketUid) params.set('ticket', page.ticketUid);
  return `#${params.toString()}`;
}
