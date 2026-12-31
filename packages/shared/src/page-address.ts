export const PROJECT_VIEWS = ['outline', 'board', 'dependencies'] as const;
export type ProjectView = (typeof PROJECT_VIEWS)[number];

export type Page =
  { name: 'start' } | { name: 'project'; projectId: string; view: ProjectView; ticketUid?: string };

export function parseAddress(hash: string): Page {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const projectId = params.get('project');
  if (!projectId) return { name: 'start' };
  const view = PROJECT_VIEWS.find((known) => known === params.get('view')) ?? 'outline';
  const ticketUid = params.get('ticket');
  return { name: 'project', projectId, view, ...(ticketUid ? { ticketUid } : {}) };
}

export function formatAddress(page: Page): string {
  if (page.name === 'start') return '';
  const params = new URLSearchParams({ project: page.projectId, view: page.view });
  if (page.ticketUid) params.set('ticket', page.ticketUid);
  return `#${params.toString()}`;
}
