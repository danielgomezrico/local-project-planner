import { v } from './adapters/schema-validator.js';

export const PROJECT_FILE = 'project.yaml';

export const PROJECT_STATUSES = ['prod', 'beta', 'internal', 'wip', 'idea'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_NAMES: Record<ProjectStatus, string> = {
  prod: 'Prod',
  beta: 'Beta',
  internal: 'Internal',
  wip: 'WIP',
  idea: 'Idea'
};

const PROJECT_KINDS = ['app', 'web', 'extension', 'library', 'cli', 'service'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export interface Deployment {
  name: string;
  url: string;
  platform?: string;
  host?: string;
  access?: string;
  note?: string;
}

export interface ProjectProfile {
  name: string;
  status: ProjectStatus;
  summary?: string;
  kind?: ProjectKind;
  platforms?: Record<string, ProjectStatus>;
  deployments?: Deployment[];
  links?: Record<string, string>;
}

export type ProfileRead =
  | { state: 'missing' }
  | { state: 'bad'; error: string }
  | { state: 'good'; profile: ProjectProfile };

const profileSchema = v.wrap<ProjectProfile>(
  v.strictObject({
    name: v.text(),
    status: v.enumOf(PROJECT_STATUSES),
    summary: v.optional(v.text()),
    kind: v.optional(v.enumOf(PROJECT_KINDS)),
    platforms: v.optional(v.record(v.enumOf(PROJECT_STATUSES))),
    deployments: v.optional(
      v.array(
        v.strictObject({
          name: v.text(),
          url: v.webAddress(),
          platform: v.optional(v.text()),
          host: v.optional(v.text()),
          access: v.optional(v.text()),
          note: v.optional(v.text())
        })
      )
    ),
    links: v.optional(v.record(v.webAddress()))
  })
);

export function checkProfile(content: unknown): ProfileRead {
  const result = profileSchema.safeParse(content);
  return result.ok
    ? { state: 'good', profile: result.data }
    : { state: 'bad', error: result.error };
}

type Titled = { name: string; profile?: ProjectProfile };

export function projectTitle(project: Titled): string {
  return project.profile?.name ?? project.name;
}

export function compareProjects(a: Titled, b: Titled): number {
  return projectTitle(a).localeCompare(projectTitle(b));
}
