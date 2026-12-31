import fs from 'node:fs/promises';
import path from 'node:path';
import {
  type DependencyEdge,
  emptyVisualHints,
  type LiveAgentPresence,
  PROJECT_FILE,
  type WorkItemKind,
  type WorkItemNode,
  type WorkItemStatusCategory
} from '@beads-viz/shared';
import type {
  DiscoveredProject,
  ProjectLoadResult,
  TaskSourcePort
} from '../../ports/task-source-port.js';
import type { ProcessRunnerPort } from '../process-runner.js';

interface RawBeadDep {
  issue_id: string;
  depends_on_id: string;
  type: string;
}

interface RawBeadIssue {
  id: string;
  title?: string;
  description?: string;
  acceptance_criteria?: string;
  notes?: string;
  status?: string;
  priority?: number;
  issue_type?: string;
  assignee?: string;
  labels?: string[];
  created_at?: string;
  updated_at?: string;
  started_at?: string;
  closed_at?: string;
  due_at?: string;
  defer_until?: string;
  external_ref?: string;
  parent?: string;
  heartbeat_at?: string;
  lease_expires_at?: string;
  wisp_type?: string;
  dependencies?: RawBeadDep[];
}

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

const KNOWN_KINDS = new Set<WorkItemKind>([
  'milestone',
  'epic',
  'story',
  'feature',
  'task',
  'bug',
  'spike',
  'decision',
  'chore',
  'gate'
]);

const INFRA_TYPES = new Set(['agent', 'role', 'message', 'event', 'patrol']);

export class BeadsCliTaskSource implements TaskSourcePort {
  readonly kind = 'beads' as const;

  constructor(
    private readonly runner: ProcessRunnerPort,
    private readonly options: {
      bdBin?: string;
      env?: NodeJS.ProcessEnv;
      maxScanDepth?: number;
    } = {}
  ) {}

  async discoverProjects(
    rootPath: string
  ): Promise<{ mode: 'single' | 'multi'; projects: DiscoveredProject[] }> {
    const absRoot = path.resolve(rootPath);
    if (await isProjectDir(absRoot)) {
      const name = path.basename(absRoot);
      return {
        mode: 'single',
        projects: [
          {
            id: slugify(name),
            name,
            path: absRoot,
            watchPaths: watchPathsOf(absRoot),
            sourceKind: 'beads',
            hasTickets: await hasBeadsDir(absRoot)
          }
        ]
      };
    }

    const places = await findProjectPlaces(absRoot, this.options.maxScanDepth ?? 3);
    const named = await Promise.all(
      places.map(async ({ projectPath }) => ({
        projectPath,
        name: path.relative(absRoot, projectPath),
        hasTickets: await hasBeadsDir(projectPath)
      }))
    );
    const usedIds = new Set<string>();
    const found = named
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ projectPath, name, hasTickets }): DiscoveredProject => {
        const id = unusedId(slugify(name), usedIds);
        usedIds.add(id);
        return {
          id,
          name,
          path: projectPath,
          watchPaths: watchPathsOf(projectPath),
          sourceKind: 'beads',
          hasTickets
        };
      });
    const realPathOf = new Map(places.map((p) => [p.projectPath, p.realPath]));
    const idByPath = new Map(found.map((p) => [realPathOf.get(p.path), p.id]));
    const projects = await Promise.all(
      found.map(async (project) => {
        const mainPath = await mainCheckoutOf(realPathOf.get(project.path) ?? project.path);
        const worktreeOf = mainPath ? idByPath.get(mainPath) : undefined;
        return worktreeOf ? { ...project, worktreeOf } : project;
      })
    );
    return { mode: 'multi', projects };
  }

  async loadProject(project: DiscoveredProject): Promise<ProjectLoadResult> {
    const bdBin = this.options.bdBin ?? process.env.BEADS_BIN ?? 'bd';
    const env = this.options.env ?? process.env;
    const syncedAt = new Date().toISOString();
    if (!project.hasTickets) return noTickets(project, syncedAt);

    const allRes = await this.runner.exec(
      bdBin,
      [
        '-C',
        project.path,
        '--readonly',
        '--no-color',
        'list',
        '--all',
        '--limit',
        '0',
        '--include-gates',
        '--include-ephemeral',
        '--json'
      ],
      { env, timeoutMs: 15_000 }
    );

    if (allRes.exitCode !== 0 && !allRes.stdout.trim()) {
      const error = allRes.stderr.trim() || `bd exited with code ${allRes.exitCode}`;
      const empty = noTickets(project, syncedAt);
      return { ...empty, project: { ...empty.project, hasRisk: true, error } };
    }

    const rawIssues = parseBdJsonArray(allRes.stdout);
    const readyUids = new Set<string>();

    const heartbeatsByTarget = new Map<string, RawBeadIssue>();
    const workIssues: RawBeadIssue[] = [];

    for (const raw of rawIssues) {
      if (!raw.id) continue;
      if (raw.wisp_type === 'heartbeat' || raw.wisp_type === 'ping') {
        const targetId = raw.parent ?? raw.dependencies?.[0]?.depends_on_id;
        if (targetId) heartbeatsByTarget.set(targetId, raw);
        continue;
      }
      if (raw.issue_type && INFRA_TYPES.has(raw.issue_type)) {
        continue;
      }
      workIssues.push(raw);
    }

    const items: WorkItemNode[] = [];
    const edges: DependencyEdge[] = [];

    for (const raw of workIssues) {
      const uid = makeUid(project.id, raw.id);
      const kind = normalizeKind(raw.issue_type);
      const status = (raw.status ?? 'open').toLowerCase();
      const statusCategory = normalizeStatusCategory(status);

      let parentId = raw.parent;
      const deps = raw.dependencies ?? [];
      for (const dep of deps) {
        if (dep.type === 'parent-child') {
          if (!parentId && dep.issue_id === raw.id) {
            parentId = dep.depends_on_id;
          }
          continue;
        }
        if (
          dep.type === 'blocks' ||
          dep.type === 'waits-for' ||
          dep.type === 'relates-to' ||
          dep.type === 'relates_to'
        ) {
          const edgeKind =
            dep.type === 'waits-for'
              ? 'waits-for'
              : dep.type === 'blocks'
                ? 'blocks'
                : 'relates-to';

          const sourceUid = makeUid(project.id, dep.depends_on_id);
          const targetUid = makeUid(project.id, dep.issue_id);
          edges.push({
            id: `${sourceUid}--${edgeKind}-->${targetUid}`,
            sourceUid,
            targetUid,
            kind: edgeKind,
            isCrossProject: false,
            isOnCriticalPath: false
          });
        }
      }

      const liveAgents: LiveAgentPresence[] = [];
      const wispHb = heartbeatsByTarget.get(raw.id);
      if (status === 'in_progress' || raw.heartbeat_at || wispHb) {
        const actorName = raw.assignee ?? wispHb?.assignee ?? 'worker';
        const provider = inferProvider(actorName, raw.labels ?? []);
        const lastHeartbeatAt =
          raw.heartbeat_at ?? wispHb?.updated_at ?? raw.started_at ?? raw.updated_at;
        liveAgents.push({
          provider,
          actorName,
          runState: raw.heartbeat_at || wispHb ? 'heartbeating' : 'running',
          startedAt: raw.started_at ?? raw.updated_at,
          lastHeartbeatAt,
          leaseExpiresAt: raw.lease_expires_at
        });
      }

      items.push({
        uid,
        id: raw.id,
        projectId: project.id,
        projectName: project.name,
        projectPath: project.path,
        parentUid: parentId ? makeUid(project.id, parentId) : undefined,
        kind,
        title: raw.title ?? raw.id,
        description: raw.description,
        acceptanceCriteria: raw.acceptance_criteria,
        notes: raw.notes,
        status,
        statusCategory,
        priority: typeof raw.priority === 'number' ? raw.priority : 2,
        assignee: raw.assignee,
        labels: Array.isArray(raw.labels) ? raw.labels : [],
        createdAt: raw.created_at ?? syncedAt,
        updatedAt: raw.updated_at ?? syncedAt,
        startedAt: raw.started_at,
        closedAt: raw.closed_at,
        dueAt: raw.due_at,
        deferUntil: raw.defer_until,
        externalRef: raw.external_ref,
        liveAgents,
        hints: emptyVisualHints()
      });
    }

    const summary = { ...noTickets(project, syncedAt).project, totalCount: items.length };
    return { project: summary, items, edges, readyUids };
  }
}

function noTickets(project: DiscoveredProject, lastSyncedAt: string): ProjectLoadResult {
  return {
    project: {
      id: project.id,
      name: project.name,
      path: project.path,
      sourceKind: 'beads',
      lastSyncedAt,
      totalCount: 0,
      doneCount: 0,
      inProgressCount: 0,
      readyCount: 0,
      blockedCount: 0,
      activeAgents: [],
      hasRisk: false
    },
    items: [],
    edges: [],
    readyUids: new Set()
  };
}

function watchPathsOf(projectPath: string): string[] {
  return [path.join(projectPath, '.beads'), path.join(projectPath, PROJECT_FILE)];
}

export function makeUid(projectId: string, beadId: string): string {
  return `${projectId}:${beadId}`;
}

async function mainCheckoutOf(projectPath: string): Promise<string | null> {
  try {
    const pointer = await fs.readFile(path.join(projectPath, '.git'), 'utf8');
    const gitDir = pointer.match(/^gitdir:\s*(.+)$/m)?.[1];
    if (!gitDir) return null;
    const segments = path.resolve(projectPath, gitDir).split(`${path.sep}.git${path.sep}worktrees`);
    return segments.length === 2 ? await realPath(segments[0]) : null;
  } catch {
    return null;
  }
}

function unusedId(id: string, used: ReadonlySet<string>): string {
  let candidate = id;
  for (let suffix = 2; used.has(candidate); suffix++) candidate = `${id}-${suffix}`;
  return candidate;
}

interface ProjectPlace {
  projectPath: string;
  realPath: string;
}

async function findProjectPlaces(root: string, depth: number): Promise<ProjectPlace[]> {
  const realRoot = await realPath(root);
  const places = await Promise.all(
    (await findProjectPaths(root, depth)).map(async (projectPath) => ({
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

function realPath(target: string): Promise<string> {
  return fs.realpath(target).catch(() => target);
}

async function findProjectPaths(dir: string, depthLeft: number): Promise<string[]> {
  if (depthLeft === 0) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .filter((entry) => !SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.'))
      .map(async (entry) => {
        const child = path.join(dir, entry.name);
        return (await isProjectDir(child)) ? [child] : findProjectPaths(child, depthLeft - 1);
      })
  );
  return nested.flat();
}

async function isProjectDir(dir: string): Promise<boolean> {
  if (await hasBeadsDir(dir)) return true;
  return fs.stat(path.join(dir, PROJECT_FILE)).then(
    (stat) => stat.isFile(),
    () => false
  );
}

async function hasBeadsDir(dir: string): Promise<boolean> {
  try {
    const stat = await fs.stat(path.join(dir, '.beads'));
    return stat.isDirectory();
  } catch {
    return false;
  }
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'project'
  );
}

function normalizeKind(raw?: string): WorkItemKind {
  const lowered = (raw ?? 'task').toLowerCase();
  if (lowered === 'feat' || lowered === 'enhancement') return 'feature';
  if (lowered === 'dec' || lowered === 'adr') return 'decision';
  if (KNOWN_KINDS.has(lowered as WorkItemKind)) return lowered as WorkItemKind;
  return 'task';
}

function normalizeStatusCategory(status: string): WorkItemStatusCategory {
  if (status === 'closed' || status === 'done') return 'done';
  if (status === 'in_progress' || status === 'wip') return 'wip';
  if (status === 'blocked') return 'blocked';
  if (status === 'deferred' || status === 'on_hold') return 'deferred';
  return 'active';
}

function inferProvider(actor: string, labels: string[]): 'agy' | 'claude' | 'beads-worker' {
  const hay = `${actor} ${labels.join(' ')}`.toLowerCase();
  if (hay.includes('agy') || hay.includes('antigravity') || hay.includes('gemini')) return 'agy';
  if (hay.includes('claude') || hay.includes('anthropic')) return 'claude';
  return 'beads-worker';
}

export function parseBdJsonArray(stdout: string): RawBeadIssue[] {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start === -1 || end === -1 || end < start) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed.slice(start, end + 1));
    return Array.isArray(parsed) ? (parsed as RawBeadIssue[]) : [];
  } catch {
    return [];
  }
}
