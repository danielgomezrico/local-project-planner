import fs from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_FILE } from '@beads-viz/shared';

const SKIP_DIRS = new Set([
  '.git',
  '.beads',
  'node_modules',
  'dist',
  'build',
  '.worktrees',
  '.next',
  '.turbo',
  'coverage',
  'target',
  '.dart_tool'
]);

export interface ProjectPlace {
  projectPath: string;
  realPath: string;
}

type OpenFolder = (dir: string) => Promise<unknown>;

export class LinkGate {
  private queue: Promise<unknown> = Promise.resolve();
  private unanswered = false;

  constructor(
    private readonly openFolder: OpenFolder = (dir) => fs.readdir(dir),
    private readonly maxWaitMs = 10_000
  ) {}

  opens(link: string): Promise<boolean> {
    const turn = this.queue.then(() => this.tryLink(link));
    this.queue = turn;
    return turn;
  }

  private async tryLink(link: string): Promise<boolean> {
    if (this.unanswered) return false;
    this.unanswered = true;
    const answer = this.openFolder(link)
      .then(
        () => true,
        () => false
      )
      .finally(() => {
        this.unanswered = false;
      });
    let timer: NodeJS.Timeout | undefined;
    const tooLate = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        console.warn(
          `[warn] ${link} does not open. Linked projects are left out until it does; macOS may be asking for access to its drive.`
        );
        resolve(false);
      }, this.maxWaitMs);
    });
    return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer));
  }
}

export class ProjectFolders {
  constructor(private readonly links: LinkGate) {}

  async find(root: string, depth: number): Promise<ProjectPlace[]> {
    const realRoot = await realPath(root);
    const places = await Promise.all(
      (await this.findPaths(root, depth)).map(async (projectPath) => ({
        projectPath,
        realPath: await realPath(projectPath)
      }))
    );
    const isLinked = (place: ProjectPlace) =>
      path.relative(root, place.projectPath) !== path.relative(realRoot, place.realPath);
    const bestNameFirst = places.sort(
      (a, b) =>
        Number(isLinked(a)) - Number(isLinked(b)) ||
        a.projectPath.split(path.sep).length - b.projectPath.split(path.sep).length ||
        a.projectPath.localeCompare(b.projectPath)
    );
    const placeByRealPath = new Map<string, ProjectPlace>();
    for (const place of bestNameFirst) {
      if (!placeByRealPath.has(place.realPath)) placeByRealPath.set(place.realPath, place);
    }
    return [...placeByRealPath.values()];
  }

  private async findPaths(dir: string, depthLeft: number): Promise<string[]> {
    if (depthLeft === 0) return [];
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const nested = await Promise.all(
      entries
        .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
        .filter((entry) => !SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.'))
        .map(async (entry) => {
          const child = path.join(dir, entry.name);
          if (entry.isSymbolicLink() && !(await this.links.opens(child))) return [];
          return (await isProjectDir(child)) ? [child] : this.findPaths(child, depthLeft - 1);
        })
    );
    return nested.flat();
  }
}

export function realPath(target: string): Promise<string> {
  return fs.realpath(target).catch(() => target);
}

export async function isProjectDir(dir: string): Promise<boolean> {
  if (await hasBeadsDir(dir)) return true;
  return fs.stat(path.join(dir, PROJECT_FILE)).then(
    (stat) => stat.isFile(),
    () => false
  );
}

export async function hasBeadsDir(dir: string): Promise<boolean> {
  try {
    const stat = await fs.stat(path.join(dir, '.beads'));
    return stat.isDirectory();
  } catch {
    return false;
  }
}
