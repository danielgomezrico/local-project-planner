import type { ChatTurnRequest, WorkspaceSnapshot } from '@local-project-planner/shared';

export function buildTaskChangePrompt(
  request: ChatTurnRequest,
  snapshot: WorkspaceSnapshot
): { prompt: string; cwd: string; addDirs: string[] } {
  const selectedNodes = snapshot.items.filter((i) => request.selectedUids.includes(i.uid));
  const selectedProjects = snapshot.projects.filter(
    (p) => request.projectIds.includes(p.id) || selectedNodes.some((n) => n.projectId === p.id)
  );
  const targetProjects = selectedProjects.length > 0 ? selectedProjects : snapshot.projects;
  const primaryCwd = targetProjects[0]?.path ?? snapshot.folders[0]?.path ?? process.cwd();
  const addDirs = targetProjects.map((p) => p.path);

  const lines: string[] = [
    'You are updating Beads (`bd`) task graphs from Local Project Planner.',
    request.mode === 'preview'
      ? 'MODE: PREVIEW ONLY. Do NOT execute mutating `bd` commands. Output the exact `bd` commands you would run and explain the resulting hierarchy/dependency changes.'
      : 'MODE: EXECUTE LIVE. Apply the requested changes directly using `bd -C <projectPath> ...` commands (create, update, dep, close, reopen). Keep dependencies acyclic and report each modified bead ID.',
    '',
    'Target projects:'
  ];

  for (const proj of targetProjects) {
    lines.push(
      `- ${proj.name} (${proj.path}) — ${proj.doneCount}/${proj.totalCount} done, ${proj.inProgressCount} in_progress, ${proj.readyCount} ready, ${proj.blockedCount} blocked`
    );
  }

  if (selectedNodes.length > 0) {
    lines.push('', 'Selected nodes in focus:');
    for (const node of selectedNodes) {
      const parent = node.parentUid
        ? snapshot.items.find((i) => i.uid === node.parentUid)?.id
        : undefined;
      const blockers = snapshot.edges
        .filter((e) => e.targetUid === node.uid && (e.kind === 'blocks' || e.kind === 'waits-for'))
        .map((e) => snapshot.items.find((i) => i.uid === e.sourceUid)?.id)
        .filter(Boolean);
      const blocks = snapshot.edges
        .filter((e) => e.sourceUid === node.uid && (e.kind === 'blocks' || e.kind === 'waits-for'))
        .map((e) => snapshot.items.find((i) => i.uid === e.targetUid)?.id)
        .filter(Boolean);
      lines.push(
        `- [${node.projectName}] ${node.id} (${node.kind}, P${node.priority}, ${node.status}): "${node.title}"` +
          (parent ? ` | parent=${parent}` : '') +
          (blockers.length > 0 ? ` | blocked-by=${blockers.join(',')}` : '') +
          (blocks.length > 0 ? ` | blocks=${blocks.join(',')}` : '')
      );
    }
  }

  lines.push('', 'User request:', request.prompt.trim());

  return {
    prompt: lines.join('\n'),
    cwd: primaryCwd,
    addDirs
  };
}
