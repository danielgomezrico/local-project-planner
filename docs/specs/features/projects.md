# Project features

What each project is, where it runs and how far it is.

## Details of a project

- **Id**: `projects.details`
- **What**: `project.yaml` gives the name, the status, the platforms, the deployments and the links of a project. A change shows at once. A bad file shows its error and hides no ticket.
- **State**: ready
- **Where**: `packages/shared/src/project-profile.ts`, `packages/server/src/ports/project-profile-port.ts`, `packages/server/src/adapters/yaml-profile-source.ts`
- **Tests**: `packages/shared/test/project-profile.test.ts` "names the wrong part of the file", `packages/server/test/project-files.test.ts` "lists an idea that has only project.yaml, and asks bd nothing about it", `packages/server/test/project-reads.test.ts` "shows an edit of project.yaml without a read of the tickets", `packages/server/test/project-reads.test.ts` "keeps the tickets of a project whose project.yaml is wrong"
- **Spec**: [Projects](../projects.md#the-details-of-a-project-live-in-its-own-repository)

## Project commands for agents

- **Id**: `projects.commands`
- **What**: `beads-viz projects --json` prints the details and the progress of all projects. `beads-viz project check` says if a file is right.
- **State**: ready
- **Where**: `packages/server/src/project-commands.ts`, `packages/server/src/adapters/running-server.ts`, `packages/shared/src/project-report.ts`
- **Tests**: `packages/server/test/project-commands.test.ts` "prints the details and the progress of each project as JSON, without worktree copies", `packages/server/test/project-commands.test.ts` "checks one project.yaml and fails with the reason"
- **Spec**: [Projects](../projects.md#the-commands-ask-the-running-server-first)

## Progress of milestones and epics

- **Id**: `projects.progress`
- **What**: The Overview tab shows the details of the project, then each milestone with its epics, each with a bar of implemented, in progress, planned and backlog tickets. A click on an epic opens it in the outline.
- **State**: planned: bv tickets of the project planner
- **Where**: `docs/specs/projects.md`
- **Tests**: none
- **Spec**: [Projects](../projects.md#the-details-of-a-project-live-in-its-own-repository)

## All projects on one page

- **Id**: `projects.home`
- **What**: The first page lists all projects by status, each with its platforms, deployments and progress.
- **State**: planned: bv tickets of the project planner
- **Where**: `docs/specs/projects.md`
- **Tests**: none
- **Spec**: [Projects](../projects.md#the-details-of-a-project-live-in-its-own-repository)
