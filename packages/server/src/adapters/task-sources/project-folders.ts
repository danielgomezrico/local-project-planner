import fs from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_FILE, w } from '@local-project-planner/shared';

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
  name: string;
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
        w(
          `${link} does not open. Its projects are left out until it does; macOS may be asking for access to its drive.`
        );
        resolve(false);
      }, this.maxWaitMs);
    });
    return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer));
  }
}

export class ProjectFolders {
  private readonly gates = new Map<string, LinkGate>();

  constructor(private readonly links: LinkGate) {}

  async findAll(
    roots: string[],
    depth: number
  ): Promise<{ places: ProjectPlace[]; unreadable: string[] }> {
    const answers = await Promise.all(
      roots.map(async (root) => {
        if (!(await this.gateOf(root).opens(root))) return null;
        if (!(await isProjectDir(root))) return this.find(root, depth);
        return [{ name: path.basename(root), projectPath: root, realPath: await realPath(root) }];
      })
    );
    const placeByRealPath = new Map<string, ProjectPlace>();
    const usedNames = new Set<string>();
    for (const [position, places] of answers.entries()) {
      for (const place of places ?? []) {
        if (placeByRealPath.has(place.realPath)) continue;
        const isNameFree = !usedNames.has(place.name);
        const name = isNameFree ? place.name : `${place.name} (${path.basename(roots[position])})`;
        usedNames.add(name);
        placeByRealPath.set(place.realPath, { ...place, name });
      }
    }
    return {
      places: [...placeByRealPath.values()],
      unreadable: roots.filter((_, position) => answers[position] === null)
    };
  }

  private gateOf(root: string): LinkGate {
    const gate = this.gates.get(root) ?? new LinkGate();
    this.gates.set(root, gate);
    return gate;
  }

  private async find(root: string, depth: number): Promise<ProjectPlace[]> {
    const realRoot = await realPath(root);
    const places = await Promise.all(
      (await this.findPaths(root, depth)).map(async (projectPath) => ({
        name: path.relative(root, projectPath),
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
    return [...placeByRealPath.values()].sort((a, b) => a.name.localeCompare(b.name));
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
