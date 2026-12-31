import {
  type Deployment,
  PROJECT_STATUS_NAMES,
  type ProjectProfile,
  type ProjectStatus
} from '@beads-viz/shared';
import type { ReactNode } from 'react';
import { ExternalLink } from '../adapters/icon-adapter.js';

const SPECIAL_NAMES: Record<string, string> = { cli: 'CLI', ios: 'iOS', macos: 'macOS' };

function shownName(key: string): string {
  return SPECIAL_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

export function StatusTag({ status }: { status: ProjectStatus }) {
  return <span className={`status-tag is-${status}`}>{PROJECT_STATUS_NAMES[status]}</span>;
}

export function OutsideLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a className="outside-link" href={url} target="_blank" rel="noreferrer" title={url}>
      {children}
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

export function PlatformList({ platforms }: Pick<ProjectProfile, 'platforms'>) {
  return (
    <ul className="platforms">
      {Object.entries(platforms ?? {}).map(([platform, status]) => (
        <li key={platform}>
          {shownName(platform)}
          <StatusTag status={status} />
        </li>
      ))}
    </ul>
  );
}

function DeploymentEntry({ deployment }: { deployment: Deployment }) {
  const place = [deployment.host, deployment.access].filter(Boolean).join(', ');
  return (
    <li>
      <OutsideLink url={deployment.url}>{deployment.name}</OutsideLink>
      <span className="facts__address">{deployment.url.replace(/^https?:\/\/|\/$/g, '')}</span>
      {place && <span>{place}</span>}
      {deployment.note && <p>{deployment.note}</p>}
    </li>
  );
}

export function ProjectFacts({ profile }: { profile: ProjectProfile }) {
  const { status, kind, summary, platforms, deployments = [], links = {} } = profile;
  return (
    <section aria-label="Details">
      {summary && <p className="facts__summary">{summary}</p>}
      <dl className="facts">
        <dt>Status</dt>
        <dd>
          <StatusTag status={status} />
          {kind && <span className="facts__kind">{shownName(kind)}</span>}
        </dd>
        {platforms && (
          <>
            <dt>Platforms</dt>
            <dd>
              <PlatformList platforms={platforms} />
            </dd>
          </>
        )}
        <dt>Deployed</dt>
        <dd>
          {deployments.length === 0 && 'Nowhere'}
          <ul className="facts__deployments">
            {deployments.map((deployment) => (
              <DeploymentEntry
                key={`${deployment.name} ${deployment.url}`}
                deployment={deployment}
              />
            ))}
          </ul>
        </dd>
        {Object.keys(links).length > 0 && (
          <>
            <dt>Links</dt>
            <dd className="facts__links">
              {Object.entries(links).map(([name, url]) => (
                <OutsideLink key={name} url={url}>
                  {shownName(name)}
                </OutsideLink>
              ))}
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
