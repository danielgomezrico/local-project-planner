import type { IncomingHttpHeaders } from 'node:http';
import { isIP } from 'node:net';
import { PUBLISHED_PAGE_ORIGIN } from '@local-project-planner/shared';

export type RequestAccess = 'local' | 'published' | 'refused';

function hostName(host: string): string {
  const [name] = host.startsWith('[') ? [host.slice(1, host.indexOf(']'))] : host.split(':');
  return name.toLowerCase();
}

export function requestAccess(
  { host = '', origin }: IncomingHttpHeaders,
  localDomain: string
): RequestAccess {
  const name = hostName(host);
  if (!isIP(name) && name !== 'localhost' && name !== localDomain.toLowerCase()) return 'refused';
  if (origin === undefined || origin === `http://${host}`) return 'local';
  return origin === PUBLISHED_PAGE_ORIGIN ? 'published' : 'refused';
}
