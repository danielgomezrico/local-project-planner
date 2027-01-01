import type { Deployment, ProjectStatus } from '@local-project-planner/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { WorkspaceMother } from '../../shared/test/mothers/workspace-mother.js';
import { addressProblem } from '../src/index.js';

const INTERNAL = [
  'https://showcase.example',
  'https://shop.retail.showcase.example/menu',
  'https://shop.showcase.workers.dev',
  'https://shop.someone.workers.dev',
  'https://SHOP.pages.dev./'
];
const OWN = [
  'https://shop.example',
  'https://play.google.com/store/apps/details?id=com.shop',
  'https://notshowcase.example',
  'https://workers.dev.shop.example',
  'https://shop.example/?from=shop.pages.dev'
];

function subject(
  status: ProjectStatus,
  urls: string[],
  platforms?: Record<string, ProjectStatus>,
  platform?: string
) {
  const deployments: Deployment[] = urls.map((url) => ({ name: 'Place', url, platform }));
  return addressProblem(WorkspaceMother.profile({ status, platforms, deployments }), [
    'showcase.example'
  ]);
}

describe('the status that an address allows', () => {
  it('is not prod or beta when every place is on an internal domain or on a default address of Cloudflare', () => {
    for (const url of INTERNAL) {
      expect(subject('prod', [url])).toContain('status');
      expect(subject('beta', [url])).toContain('status');
      expect(subject('internal', [url])).toBeUndefined();
    }
    expect(subject('prod', INTERNAL)).toContain('internal');
  });

  it('is any status with one place of its own, or with no place at all', () => {
    for (const url of OWN) expect(subject('prod', [...INTERNAL, url])).toBeUndefined();
    expect(subject('prod', [])).toBeUndefined();
  });

  it('is judged for each platform by its own places', () => {
    const deployments = [
      { name: 'Store', platform: 'android', url: OWN[1] },
      { name: 'Web', platform: 'web', url: INTERNAL[2] }
    ];
    const check = (platforms: Record<string, ProjectStatus>, places: Deployment[] = deployments) =>
      addressProblem(WorkspaceMother.profile({ status: 'prod', platforms, deployments: places }), [
        'showcase.example'
      ]);

    expect(check({ android: 'prod', web: 'prod' })).toContain('platforms.web');
    expect(check({ android: 'prod', web: 'internal', ios: 'beta' })).toBeUndefined();
    const unnamed = [...deployments, { name: 'Site', url: OWN[0] }];
    expect(check({ android: 'prod', web: 'prod' }, unnamed)).toBeUndefined();
  });

  it('never depends on the order or the number of the places', () => {
    const places = fc.array(fc.constantFrom(...INTERNAL, ...OWN), { minLength: 1, maxLength: 8 });
    fc.assert(
      fc.property(
        places,
        fc.constantFrom<ProjectStatus>('prod', 'beta', 'internal', 'wip'),
        (urls, status) => {
          const isRefused =
            ['prod', 'beta'].includes(status) && urls.every((url) => INTERNAL.includes(url));
          expect(Boolean(subject(status, urls))).toBe(isRefused);
        }
      )
    );
  });
});
