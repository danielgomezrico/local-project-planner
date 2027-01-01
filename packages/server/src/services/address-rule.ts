import type { Deployment, ProjectProfile, ProjectStatus } from '@local-project-planner/shared';

const SHARED_DOMAINS = ['workers.dev', 'pages.dev'];
const ABOVE_INTERNAL: readonly ProjectStatus[] = ['prod', 'beta'];

function isOn(domains: string[], { url }: Deployment): boolean {
  const host = new URL(url).hostname.replace(/\.$/, '');
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function addressProblem(
  profile: ProjectProfile,
  ownInternalDomains: string[] = []
): string | undefined {
  const domains = [...ownInternalDomains, ...SHARED_DOMAINS];
  const isTooHigh = (status: ProjectStatus, places: Deployment[]) =>
    ABOVE_INTERNAL.includes(status) &&
    places.length > 0 &&
    places.every((place) => isOn(domains, place));
  const refusal = (key: string, status: ProjectStatus) =>
    `${key}: ${status} needs a domain of its own or a public page in a store. Each address here is on ${domains.join(', ')}, so write internal`;
  const { status, platforms = {}, deployments = [] } = profile;
  if (isTooHigh(status, deployments)) return refusal('status', status);
  const wrong = Object.entries(platforms).find(([platform, platformStatus]) => {
    const places = deployments.filter((place) => !place.platform || place.platform === platform);
    return places.some((place) => place.platform) && isTooHigh(platformStatus, places);
  });
  return wrong && refusal(`platforms.${wrong[0]}`, wrong[1]);
}
