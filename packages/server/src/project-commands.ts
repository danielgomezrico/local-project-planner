import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PROGRESS_STAGE_NAMES,
  PROGRESS_STAGES,
  PROJECT_FILE,
  type ProjectReport,
  reportProjects,
  type WorkspaceSnapshot
} from '@local-project-planner/shared';
import { GitLastCommitSource } from './adapters/git-last-commit-source.js';
import { readInternalDomains } from './adapters/internal-domains.js';
import { NodeProcessRunner } from './adapters/process-runner.js';
import { fetchRunningSnapshot } from './adapters/running-server.js';
import { BeadsCliTaskSource } from './adapters/task-sources/beads-cli-task-source.js';
import { YamlProfileSource } from './adapters/yaml-profile-source.js';
import { addressProblem } from './services/address-rule.js';
import { BeadsLiveMonitor } from './services/beads-live-monitor.js';
import { ProjectFolderStore } from './services/project-folder-store.js';

export interface ProjectCommandContext {
  print: (line: string) => void;
  port: number;
  readFolders?: (folders: string[]) => Promise<WorkspaceSnapshot>;
}

export async function runProjectCommand(
  args: string[],
  context: ProjectCommandContext
): Promise<number | null> {
  const [command, ...rest] = args;
  const paths = rest.filter((arg) => !arg.startsWith('-'));
  if (command === 'projects') {
    await listProjects(paths[0], rest.includes('--json'), context);
    return 0;
  }
  if (command === 'project') {
    if (paths[0] === 'check') return checkProject(paths[1] ?? '.', context.print);
    context.print('Use: local-project-planner project check [folder]');
    return 1;
  }
  return null;
}

async function listProjects(
  folder: string | undefined,
  asJson: boolean,
  { print, port, readFolders = readFoldersOnce }: ProjectCommandContext
): Promise<void> {
  const running = await fetchRunningSnapshot(port);
  const onlyFolder = folder && path.resolve(folder);
  const isRunningThere =
    !onlyFolder || running?.folders.map(({ path: known }) => known).join() === onlyFolder;
  const reports = reportProjects(
    running && isRunningThere
      ? running
      : await readFolders(await new ProjectFolderStore({ onlyFolder }).load())
  );
  if (asJson) print(JSON.stringify(reports, null, 2));
  else for (const report of reports) print(lineOf(report));
}

function lineOf(report: ProjectReport): string {
  const counts = PROGRESS_STAGES.map(
    (stage) => `${report.tickets[stage]} ${PROGRESS_STAGE_NAMES[stage]}`
  ).join(', ');
  const progress =
    report.percentImplemented === null ? 'no tickets' : `${report.percentImplemented}% (${counts})`;
  const urls = (report.deployments ?? []).map((deployment) => deployment.url);
  return [
    `${report.name} [${report.status ?? 'no status'}]`,
    progress,
    ...urls,
    ...report.problems
  ].join(' | ');
}

async function checkProject(folder: string, print: (line: string) => void): Promise<number> {
  const root = await folderOf(path.resolve(folder));
  const read = await new YamlProfileSource().read(root);
  const file = path.join(root, PROJECT_FILE);
  if (read.state === 'missing') {
    print(`${file} does not exist`);
    return 1;
  }
  const error =
    read.state === 'bad' ? read.error : addressProblem(read.profile, await readInternalDomains());
  if (read.state === 'bad' || error) {
    print(`${file} is wrong: ${error}`);
    return 1;
  }
  print(`${file} is right: ${read.profile.name}, ${read.profile.status}`);
  return 0;
}

async function folderOf(target: string): Promise<string> {
  const isFile = await fs.stat(target).then(
    (stat) => stat.isFile(),
    () => false
  );
  return isFile ? path.dirname(target) : target;
}

async function readFoldersOnce(folders: string[]): Promise<WorkspaceSnapshot> {
  const runner = new NodeProcessRunner();
  const monitor = new BeadsLiveMonitor({
    folders,
    taskSource: new BeadsCliTaskSource(runner),
    profileSource: new YamlProfileSource(),
    lastCommitSource: new GitLastCommitSource(runner),
    fileWatcher: { watch: () => ({ close: async () => {} }) },
    agentAdapters: [],
    onUpdate: () => {}
  });
  const snapshot = await monitor.start();
  await monitor.stop();
  return snapshot;
}
