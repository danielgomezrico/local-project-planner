import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { w } from '@local-project-planner/shared';

export type FolderChange = { ok: true; folders: string[] } | { ok: false; error: string };

export interface ProjectFolderStoreOptions {
  stateFilePath?: string;
  homeDir?: string;
  defaultFolder?: string;
  onlyFolder?: string;
}

export class ProjectFolderStore {
  private readonly stateFilePath: string;
  private readonly homeDir: string;
  private folders: string[] = [];

  constructor(private readonly options: ProjectFolderStoreOptions = {}) {
    this.homeDir = options.homeDir ?? os.homedir();
    const configRoot = process.env.XDG_CONFIG_HOME ?? path.join(this.homeDir, '.config');
    this.stateFilePath =
      options.stateFilePath ??
      process.env.LOCAL_PROJECT_PLANNER_STATE_FILE ??
      path.join(configRoot, 'local-project-planner', 'state.json');
  }

  async load(): Promise<string[]> {
    const { onlyFolder, defaultFolder = 'projects' } = this.options;
    const saved = onlyFolder ? [onlyFolder] : await this.readSaved();
    this.folders = this.resolveAll(saved.length > 0 ? saved : [defaultFolder]);
    return [...this.folders];
  }

  async change(paths: string[]): Promise<FolderChange> {
    const next = this.resolveAll(paths);
    if (next.length === 0) return { ok: false, error: 'Keep at least one folder' };
    for (const folder of next.filter((candidate) => !this.folders.includes(candidate))) {
      if (!(await isFolder(folder))) {
        return { ok: false, error: `${folder} is not a folder on this computer` };
      }
    }
    this.folders = next;
    if (!this.options.onlyFolder) await this.save();
    return { ok: true, folders: [...next] };
  }

  private resolveAll(paths: string[]): string[] {
    const resolved = paths
      .map((text) => text.trim())
      .filter((text) => text !== '')
      .map((text) => path.resolve(this.homeDir, text.replace(/^~(?=$|[/\\])/, this.homeDir)));
    return [...new Set(resolved)];
  }

  private async readSaved(): Promise<string[]> {
    try {
      const { folders } = JSON.parse(await fs.readFile(this.stateFilePath, 'utf8'));
      return Array.isArray(folders) ? folders.filter((entry) => typeof entry === 'string') : [];
    } catch {
      return [];
    }
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.stateFilePath), { recursive: true });
      await fs.writeFile(
        this.stateFilePath,
        `${JSON.stringify({ folders: this.folders }, null, 2)}\n`
      );
    } catch (error) {
      w(`The project folders are not saved in ${this.stateFilePath}: ${String(error)}`);
    }
  }
}

function isFolder(target: string): Promise<boolean> {
  return fs.stat(target).then(
    (stat) => stat.isDirectory(),
    () => false
  );
}
