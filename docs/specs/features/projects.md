# Project features

What each project is, where it runs and how far it is.

## Details of a project

- **Id**: `projects.details`
- **What**: `project.yaml` gives the name, the status, the platforms, the deployments and the links of a project. A change shows at once. A bad file shows its error and hides no ticket.
- **State**: ready
- **Where**: `packages/shared/src/project-profile.ts`, `packages/server/src/ports/project-profile-port.ts`, `packages/server/src/adapters/yaml-profile-source.ts`, `packages/server/src/adapters/task-sources/project-folders.ts`
- **Tests**: `packages/shared/test/project-profile.test.ts` "names the wrong part of the file", `packages/server/test/project-files.test.ts` "lists an idea that has only project.yaml, and asks bd nothing about it", `packages/server/test/linked-projects.test.ts` "finds a project behind a link once, and prefers its real folder", `packages/server/test/linked-projects.test.ts` "lists the other projects while a linked drive waits for an answer, then adds its own", `packages/server/test/project-reads.test.ts` "shows an edit of project.yaml without a read of the tickets", `packages/server/test/project-reads.test.ts` "keeps the tickets of a project whose project.yaml is wrong"
- **Spec**: [Projects](../projects.md#the-details-of-a-project-live-in-its-own-repository)

## Project commands for agents

- **Id**: `projects.commands`
- **What**: `local-project-planner projects --json` prints the details and the progress of all projects. `local-project-planner project check` says if a file is right, and refuses a status that its addresses do not allow.
- **State**: ready
- **Where**: `packages/server/src/project-commands.ts`, `packages/server/src/services/address-rule.ts`, `packages/server/src/adapters/internal-domains.ts`, `packages/server/src/adapters/running-server.ts`, `packages/shared/src/project-report.ts`
- **Tests**: `packages/server/test/project-commands.test.ts` "prints the details and the progress of each project as JSON, without worktree copies", `packages/server/test/project-commands.test.ts` "checks one project.yaml and fails with the reason", `packages/server/test/project-commands.test.ts` "accepts every sample of the guide", `packages/server/test/project-commands.test.ts` "refuses prod when the only address is a default one of Cloudflare", `packages/server/test/address-rule.test.ts` "is judged for each platform by its own places"
- **Spec**: [Projects](../projects.md#the-commands-ask-the-running-server-first)

## Progress of milestones and epics

- **Id**: `projects.progress`
- **What**: The Overview tab shows the details of the project, then each milestone with its epics, each with a bar of implemented, in progress, planned and backlog tickets. Finished epics are folded. A click on an epic opens it in the outline.
- **State**: ready
- **Where**: `packages/shared/src/project-progress.ts`, `packages/web/src/components/ProjectOverview.tsx`, `packages/web/src/adapters/project-marks.tsx`, `packages/web/src/styles/projects.css`
- **Tests**: `packages/shared/test/project-progress.test.ts` "counts each ticket in one stage of one epic on any hierarchy", `packages/shared/test/project-progress.test.ts` "puts blocked work in planned, and deferred or P4 work in the backlog", `packages/web/test/page.test.ts` "shows the details and the epics of a project, and opens an epic in the outline", `packages/web/test/page.test.ts` "shows an idea that has no tickets"
- **Spec**: [Projects](../projects.md#progress-has-four-stages-and-blocked-work-is-planned-work)

## All projects on one page

- **Id**: `projects.home`
- **What**: The first page lists all projects, each with its status, last commit, platforms, deployments and progress.
- **State**: ready
- **Where**: `packages/web/src/components/ProjectHome.tsx`
- **Tests**: `packages/web/test/page.test.ts` "lists all projects by status when that order is chosen", `packages/web/test/page.test.ts` "opens the only project when the folder is one project"
- **Spec**: [Projects](../projects.md#the-first-page-compares-the-projects)

## The project standard when there is no project

- **Id**: `projects.standard`
- **What**: Opened in a folder without any project, or without a server that answers, the page explains the project standard: what a project is, the smallest `project.yaml` to copy, each key next to its sample, how to pick the status, and how tickets count the progress. The first project replaces it by itself.
- **State**: ready
- **Where**: `packages/shared/src/project-standard.ts`, `packages/web/src/components/ProjectStandard.tsx`, `packages/web/src/adapters/copy-button.tsx`, `packages/web/src/adapters/clipboard.ts`, `packages/web/src/styles/standard.css`
- **Tests**: `packages/shared/test/project-standard.test.ts` "has the name, the samples, the keys and the statuses of the guide, word for word", `packages/web/test/page.test.ts` "explains the project standard in a folder without projects, until one appears", `packages/web/test/page.test.ts` "explains the project standard under the error when no server answers", `packages/web/test/page.test.ts` "copies the smallest project.yaml, and says so", `packages/web/test/page.test.ts` "copies also at an address where the browser has no clipboard"
- **Spec**: [Projects](../projects.md#a-page-without-projects-explains-the-standard)

## Order of the projects

- **Id**: `projects.order`
- **What**: The first page and the sidebar sort the projects by last commit on the default branch, last ticket change, status, open tickets, percent done or name. The newest commit is first until another order is chosen, and the choice is remembered.
- **State**: ready
- **Where**: `packages/shared/src/project-order.ts`, `packages/server/src/ports/last-commit-port.ts`, `packages/server/src/adapters/git-last-commit-source.ts`, `packages/server/src/adapters/run-with-concurrency.ts`, `packages/web/src/use-project-order.ts`, `packages/web/src/adapters/preference-store.ts`, `packages/web/src/adapters/row-motion.ts`, `packages/web/src/components/ProjectOrderChoice.tsx`
- **Tests**: `packages/shared/test/project-order.test.ts` "puts the project with the newest commit first, and one without commits last", `packages/shared/test/project-order.test.ts` "keeps every project once, and equal ones by name, in any order", `packages/server/test/last-commits.test.ts` "is the one of the default branch, also while a newer branch is open", `packages/server/test/last-commits.test.ts` "follows the default branch of the remote before the usual names", `packages/server/test/last-commits.test.ts` "counts only the commits of its own folder inside a larger repository", `packages/server/test/project-reads.test.ts` "shows a new commit within a minute, without a read of the tickets", `packages/web/test/page.test.ts` "lists the project with the newest commit first, and follows a new commit", `packages/web/test/page.test.ts` "sorts both lists by the chosen order and remembers it"
- **Spec**: [Projects](../projects.md#the-project-with-the-newest-commit-is-first)
