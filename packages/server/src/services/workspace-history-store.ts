import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PathBreadcrumb, WorkspaceNavigationState } from '@beads-viz/shared';

interface PersistedWorkspaceState {
  lastRootPath?: string;
  recentPaths: string[];
}

const MAX_RECENT_PATHS = 12;

export class WorkspaceHistoryStore {
  private readonly stateFilePath: string;
  private state: PersistedWorkspaceState = { recentPaths: [] };

  constructor(stateFilePath?: string) {
    if (stateFilePath) {
      this.stateFilePath = stateFilePath;
    } else if (process.env.BEADS_VIZ_STATE_FILE) {
      this.stateFilePath = process.env.BEADS_VIZ_STATE_FILE;
    } else {
      const configRoot = process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config');
      this.stateFilePath = path.join(configRoot, 'beads-visualizer', 'state.json');
    }
  }

  async load(): Promise<PersistedWorkspaceState> {
    try {
      const raw = await fs.readFile(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
      this.state = {
        lastRootPath: typeof parsed.lastRootPath === 'string' ? parsed.lastRootPath : undefined,
        recentPaths: Array.isArray(parsed.recentPaths)
          ? parsed.recentPaths
              .filter((p): p is string => typeof p === 'string')
              .slice(0, MAX_RECENT_PATHS)
          : []
      };
    } catch {
      this.state = { recentPaths: [] };
    }
    return this.state;
  }

  async resolveInitialPath(
    explicitPath: string | undefined,
    fallbackPath: string
  ): Promise<string> {
    await this.load();
    if (explicitPath) {
      return path.resolve(explicitPath);
    }
    if (this.state.lastRootPath && (await directoryExists(this.state.lastRootPath))) {
      return path.resolve(this.state.lastRootPath);
    }
    return path.resolve(fallbackPath);
  }

  async recordVisit(targetPath: string): Promise<WorkspaceNavigationState> {
    const resolved = path.resolve(targetPath);
    const deduped = [resolved, ...this.state.recentPaths.filter((p) => p !== resolved)].slice(
      0,
      MAX_RECENT_PATHS
    );
    this.state = {
      lastRootPath: resolved,
      recentPaths: deduped
    };
    await this.save();
    return this.getNavigationState(resolved);
  }

  getNavigationState(currentPath: string): WorkspaceNavigationState {
    const resolved = path.resolve(currentPath);
    const parent = path.dirname(resolved);
    const parentPath = parent !== resolved ? parent : null;
    return {
      currentPath: resolved,
      parentPath,
      breadcrumbs: buildBreadcrumbs(resolved),
      recentPaths: [...this.state.recentPaths]
    };
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.stateFilePath), { recursive: true });
      await fs.writeFile(this.stateFilePath, `${JSON.stringify(this.state, null, 2)}\n`, 'utf8');
    } catch {}
  }
}

export function buildBreadcrumbs(absPath: string): PathBreadcrumb[] {
  const resolved = path.resolve(absPath);
  const parsed = path.parse(resolved);
  const rel = resolved.slice(parsed.root.length);
  const segments = rel.split(path.sep).filter(Boolean);

  const crumbs: PathBreadcrumb[] = [{ label: parsed.root, path: parsed.root }];
  let cursor = parsed.root;
  for (const seg of segments) {
    cursor = path.join(cursor, seg);
    crumbs.push({ label: seg, path: cursor });
  }
  return crumbs;
}

async function directoryExists(dirPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}
