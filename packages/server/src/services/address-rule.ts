import type { Deployment, ProjectProfile, ProjectStatus } from '@local-project-planner/shared';

const INTERNAL_DOMAINS = ['acme.app', 'workers.dev', 'pages.dev'];
const ABOVE_INTERNAL: readonly ProjectStatus[] = ['prod', 'beta'];

function isInternal({ url }: Deployment): boolean {
  const host = new URL(url).hostname.replace(/\.$/, '');
  return INTERNAL_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function isTooHigh(status: ProjectStatus, places: Deployment[]): boolean {
  return ABOVE_INTERNAL.includes(status) && places.length > 0 && places.every(isInternal);
}

function refusal(key: string, status: ProjectStatus): string {
  const domains = INTERNAL_DOMAINS.join(', ');
  return `${key}: ${status} needs a domain of its own or a public page in a store. Each address here is on ${domains}, so write internal`;
}

export function addressProblem(profile: ProjectProfile): string | undefined {
  const { status, platforms = {}, deployments = [] } = profile;
  if (isTooHigh(status, deployments)) return refusal('status', status);
  const wrong = Object.entries(platforms).find(([platform, platformStatus]) => {
    const places = deployments.filter((place) => !place.platform || place.platform === platform);
    return places.some((place) => place.platform) && isTooHigh(platformStatus, places);
  });
  return wrong && refusal(`platforms.${wrong[0]}`, wrong[1]);
}
