import type { ProjectProfile, ProjectStatus } from './project-profile.js';

export const PROJECT_STANDARD_NAME = 'Simple Project Tracking "Manifesto"';

export const SMALLEST_PROJECT_FILE = `name: Tea Clock
status: idea
`;

export interface ProjectFileKey {
  write: string;
  sample: string;
}

export const PROJECT_FILE_KEYS: Record<keyof ProjectProfile, ProjectFileKey> = {
  name: {
    write: 'The name that its users see, not the name of the folder',
    sample: 'name: Tea Clock'
  },
  summary: {
    write: 'One line: what a user does with it. No slogans, no technology',
    sample: 'summary: Steep any tea for the right time'
  },
  status: {
    write: 'One word of the list below',
    sample: 'status: prod'
  },
  kind: {
    write: '`app`, `web`, `extension`, `library`, `cli` or `service`',
    sample: 'kind: app'
  },
  platforms: {
    write:
      'Each platform that exists or is being built, with its own status: `android`, `ios`, `web`, `macos`, `windows`, `linux`, `desktop`, `chrome`',
    sample: `platforms:
  android: prod
  ios: beta
  web: prod`
  },
  deployments: {
    write:
      'Each place where somebody can open or get it. Needs `name` and `url`; `platform`, `host`, `access` and `note` are optional',
    sample: `deployments:
  - name: Google Play
    platform: android
    url: https://play.google.com/store/apps/details?id=com.example.teaclock
  - name: Web
    platform: web
    url: https://teaclock.example
    host: Cloudflare Workers
  - name: Staging
    platform: web
    url: https://staging.teaclock.example
    access: the team, with the key in 1Password (proj-tea-clock/staging)
    note: Reset each night`
  },
  links: {
    write: 'Other addresses: `repo`, `design`, `docs`, `analytics`, a store page in review',
    sample: `links:
  repo: https://github.com/example/tea-clock
  design: https://www.figma.com/file/example`
  }
};

export const FULL_PROJECT_FILE = `${Object.values(PROJECT_FILE_KEYS)
  .map((key) => key.sample)
  .join('\n')}
`;

export const PROJECT_STATUS_MEANINGS: Record<ProjectStatus, string> = {
  prod: 'its intended users can get it now. They may be few, and the place may be private.',
  beta: 'some of its intended users can get it, and they know that it is a test.',
  internal: 'it works, but only the owner or the team can get it.',
  wip: 'it is being built, and nobody can use it yet.',
  idea: 'nothing is built.'
};
