import type { WorkspaceSnapshot } from '@local-project-planner/shared';

const ANSWER_LIMIT_MS = 5_000;

export async function fetchRunningSnapshot(port: number): Promise<WorkspaceSnapshot | null> {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/api/snapshot`, {
      signal: AbortSignal.timeout(ANSWER_LIMIT_MS)
    });
    if (!answer.ok) return null;
    const { snapshot } = (await answer.json()) as { snapshot: WorkspaceSnapshot | null };
    return snapshot;
  } catch {
    return null;
  }
}
