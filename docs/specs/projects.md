# Projects

A project is a folder with tickets, with a `project.yaml`, or with both. The file says what the project is and where it runs; the tickets say how far it is.

The guide of the file is [Simple Project Tracking "Manifesto"](../MANIFESTO.md): its keys, how to pick a status, and how an agent writes it for any project.

## Decisions

### The details of a project live in its own repository

- **What**: `project.yaml` in the root of each project is the only source of its details. The app only reads it.
- **Why**: The status was free text in each README, so no tool could read it, and a second copy in the app would drift.
- **Who**: dan, and the agents that change a project.
- **When**: 2026-12-31, accepted
- **Where**: `packages/shared/src/project-profile.ts` (`checkProfile`), `packages/server/src/adapters/yaml-profile-source.ts` (`YamlProfileSource`), `packages/server/src/adapters/task-sources/project-folders.ts` (`isProjectDir`)
- **How**: One schema checks the file and refuses unknown keys. A bad file puts its error on the project and leaves the tickets visible. A worktree shows the file of its main checkout.
- **How much**: One small file for each project. A folder with only this file is listed too, so an idea needs no tickets.

### An edit of project.yaml starts no read of the tickets

- **What**: The details have their own port, apart from the port of the tickets, and are read again on each sync.
- **Why**: A `bd` read locks the database of the project and takes far longer than one small file, and the watcher ignores changes right after a `bd` read, so an edit in that time was lost.
- **Who**: dan and the agents, who see their edit at once.
- **When**: 2026-12-31, accepted
- **Where**: `packages/server/src/ports/project-profile-port.ts` (`ProjectProfilePort`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`)
- **How**: `readProfile` adds the details to the cached tickets. A change of `project.yaml` skips the wait after a read and marks no project for `bd`.
- **How much**: One small file for each project on each sync. A new folder is found within 60 s.

### Progress has four stages, and blocked work is planned work

- **What**: Each ticket is implemented, in progress, planned or in the backlog. Backlog is priority 4 or deferred.
- **Why**: Ready and blocked say what can start now, not how much is left, and `bd` calls priority 4 the backlog.
- **Who**: dan, the reader of the bars; the agents that read the report.
- **When**: 2026-12-31, accepted
- **Where**: `packages/shared/src/project-progress.ts` (`progressStage`, `buildProjectProgress`)
- **How**: Milestones and epics are not counted, only their tickets. A ticket counts in its nearest milestone and in the highest epic below it. The status `not-possible` stays out. The percent is rounded down.
- **How much**: 100% shows only when nothing is left.

### The commands ask the running server first

- **What**: `local-project-planner projects` prints what the running server knows, and reads the folder itself only when no server answers or another folder is asked for.
- **Why**: Two `bd` reads of one project at the same time fail on its lock.
- **Who**: The agents that ask for the state of the projects.
- **When**: 2026-12-31, accepted
- **Where**: `packages/server/src/project-commands.ts` (`runProjectCommand`), `packages/server/src/adapters/running-server.ts` (`fetchRunningSnapshot`)
- **How**: `reportProjects` makes the same report from both snapshots.
- **How much**: The server answers at once; a folder with 18 projects takes some seconds.

### The first page compares the projects

- **What**: An address without a project lists all projects with their status, platforms, deployments and progress, in [the chosen order](#the-project-with-the-newest-commit-is-first). A folder that is one project opens that project.
- **Why**: The page opened the last project, so no place showed which projects are live, where, and what is left of each.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/web/src/components/ProjectHome.tsx` (`ProjectHome`), `packages/web/src/App.tsx` (`openedProject`), `packages/shared/src/page-address.ts` (`Page`)
- **How**: Only the order by status makes groups, in the order of `PROJECT_STATUSES`. There a project with no file or a wrong file is in the last group with the reason. Worktree copies stay out.
- **How much**: The last project is no longer remembered; Back and a saved link return to it.

### The project with the newest commit is first

- **What**: The first page and the sidebar share one order: last commit, last ticket change, status, open tickets, percent done or name. Last commit is the default, and the browser remembers another choice.
- **Why**: The work moves between about 40 projects, and a fixed order by name or status hid the one that was edited last.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/shared/src/project-order.ts` (`sortProjects`), `packages/web/src/use-project-order.ts` (`useProjectOrder`), `packages/web/src/adapters/preference-store.ts` (`BrowserPreferenceStore`), `packages/web/src/components/ProjectOrderChoice.tsx` (`ProjectOrderTools`, `ProjectOrderSelect`)
- **How**: One list without groups, because groups by status would put an old project in production above the newest one. What has no value is last; equal projects go by name. A live update may move a row, but not the scroll or the focus.
- **How much**: The order is not in the address, so a saved link does not carry it. There is no reverse order.

### The last commit is the newest one of all local branches

- **What**: `lastCommitAt` is the newest commit of any local branch, asked from `git` at the start, on each full read and once a minute.
- **Why**: Features are built in worktrees on their own branch, so the open branch of the main folder can look idle for days.
- **Who**: dan; the agents that read `lastCommitAt` in `local-project-planner projects --json`.
- **When**: 2026-12-31, replaced by [The last commit is the one of the default branch](#the-last-commit-is-the-one-of-the-default-branch)
- **Where**: `packages/server/src/adapters/git-last-commit-source.ts` (`GitLastCommitSource`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`)
- **How**: A project that is a folder inside a larger repository counts only the commits of its folder. The variables `GIT_*` are left out, because inside a git hook they point to another repository. When `git` gives no answer in 5 s, the last known date stays.
- **How much**: One `git log -1` for each project each minute, six at a time. Fetched work that is only on a remote branch, and changes without a commit, do not count.

### The last commit is the one of the default branch

- **What**: `lastCommitAt` is the last commit of the default branch of the repository, asked from `git` at the start, on each full read and once a minute.
- **Why**: Agents commit to worktree branches in the background, and counting those put a project near the top whose default branch had not changed for hours.
- **Who**: dan; the agents that read `lastCommitAt` in `local-project-planner projects --json`.
- **When**: 2026-12-31, accepted
- **Where**: `packages/server/src/adapters/git-last-commit-source.ts` (`GitLastCommitSource`, `defaultBranchOf`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`)
- **How**: The default branch is the one that `origin/HEAD` names, else `main`, else `master`, else the open branch. The local branch counts, not the fetched one. A folder inside a larger repository counts only the commits of its folder. The variables `GIT_*` are left out, because inside a git hook they point to another repository. When `git` gives no answer in 5 s, the last known date stays.
- **How much**: Two `git` calls for each project each minute, six projects at a time. Work on another branch counts when it is merged.

### A page without projects explains the standard

- **What**: With no project to show, the page explains the project standard with the words of [the guide](#one-guide-describes-the-file-for-all-projects). It does the same under the error when no server answers.
- **Why**: The page said only that no folder has `.beads`, which told a new user nothing and left out that a `project.yaml` is enough. The public page has no server for most people who open it, so it showed them only an error.
- **Who**: dan; who opens an empty folder or the public page.
- **When**: 2026-12-31, accepted
- **Where**: `packages/shared/src/project-standard.ts` (`PROJECT_FILE_KEYS`, `PROJECT_STATUS_MEANINGS`), `packages/web/src/components/ProjectStandard.tsx` (`ProjectStandard`), `packages/web/src/adapters/clipboard.ts` (`copyText`)
- **How**: The keys and the statuses are records over the types of the schema, so a new one does not compile without its text, and a test compares samples, keys and statuses with the guide word for word. `copyText` falls back to a selection, because `http://tasks.local` is not a secure address and has no clipboard interface.
- **How much**: A change of these parts of the guide edits two files. The rule about addresses for showing work stays only in the guide, because the page is public; the samples name an invented project for the same reason.

### One guide describes the file for all projects

- **What**: `docs/MANIFESTO.md` is the only description of `project.yaml`. The global rules of the agents, the README and this spec point to it, and [the page without projects](#a-page-without-projects-explains-the-standard) shows parts of it.
- **Why**: Each README wrote its status in its own form. An agent in another repository needs one page that says what to write, where to find it and what to leave out.
- **Who**: The agents that document a project.
- **When**: 2026-12-31, accepted
- **Where**: `docs/MANIFESTO.md`, `packages/server/test/project-commands.test.ts`
- **How**: A test runs each YAML sample of the guide through `local-project-planner project check`, so the guide and the schema cannot differ.
- **How much**: One page to keep. A new key changes the schema and the guide in one commit.

### No check of project.yaml stops a project

- **What**: No `make` command, hook or CI of any project runs `local-project-planner project check` or refuses a status in the README. The command stays for a person or an agent who wants to look.
- **Why**: The check was part of `make check` in all projects. When the command left this machine, builds, tests and deploys of products that work were red because of a description.
- **Who**: Dan, 2027-01-01; the agents of all projects.
- **When**: 2027-01-01, accepted
- **Where**: `packages/server/src/project-commands.ts` (`checkProject`), `docs/MANIFESTO.md`
- **How**: The rule `project-file` is in `retired` of each ledger, and its outcome in `exempt`, with this reason.
- **How much**: A wrong `project.yaml` is seen only where it is read: the page shows such a project with its problem.

### An address for showing the work is internal

- **What**: A deployment on a domain where the owner only shows work, or on a default address of Cloudflare gives the status `internal`, also when it is open to everybody.
- **Why**: Such an address is a place to show the work. Six projects said `prod` with only that, and the list did not show which products have a real home.
- **Who**: Dan, 2026-12-31.
- **When**: 2026-12-31, accepted
- **Where**: `docs/MANIFESTO.md`, `packages/server/src/services/address-rule.ts` (`addressProblem`), `packages/server/src/adapters/internal-domains.ts` (`readInternalDomains`), `packages/server/src/project-commands.ts` (`checkProject`)
- **How**: The guide has the rule in "Pick the status", and `local-project-planner project check` refuses `beta` or `prod` when every address is such a one, for the project and for each platform that names its deployments. A domain of its own or a public page in a store makes it `beta` or `prod`. The default addresses are in the server; the domains of the owner are in `internalDomains` of `~/.config/local-project-planner/private.json`, because this repository is public.
- **How much**: Only the command refuses; the page still shows such a project. An internal track of a store has no address that tells it apart, so only the guide says it. A project changes its status when it moves to its own domain, in the same commit.

### The projects come from a list of folders

- **What**: The reader sets the folders where the projects are, in the menu at the top left or on the page without projects. The list is saved; until it is set it is `~/projects`.
- **Why**: The page read one folder at a time, so projects in two places never stood on one page, and without a folder the command read the folder of the shell.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/server/src/services/project-folder-store.ts` (`ProjectFolderStore`), `packages/server/src/adapters/task-sources/project-folders.ts` (`ProjectFolders`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`), `packages/web/src/components/FolderMenu.tsx` (`FolderMenu`), `packages/web/src/components/FolderForm.tsx` (`FolderForm`)
- **How**: The first folder of the list names its projects first, so a folder that is added changes no address of a project. A project in two folders is listed once; a second project with the same name also shows its folder. A change reads only the new projects. Each folder has its own `LinkGate`, so a drive that waits for an answer of macOS does not hide the others. A folder that cannot be read stays in the list and says so.
- **How much**: It replaces the last folder, Up and the recent folders. The path is typed, because a browser does not give the path of a folder. `local-project-planner <folder>` shows only that folder for one run and saves nothing. An open question of macOS blocks one thread for each such folder.

### A project behind a link is a project

- **What**: The scan follows links. A project that is found twice is listed once, by its real folder, else by its shortest path.
- **Why**: Part of `~/projects` lives on another drive behind links, and those projects were missing without a word.
- **Who**: dan, and the agents that read the list.
- **When**: 2026-12-31, accepted
- **Where**: `packages/server/src/adapters/task-sources/project-folders.ts` (`ProjectFolders`, `LinkGate`)
- **How**: Projects and worktree copies are compared by real path. A loop ends at the depth of the scan; a broken link is skipped. `LinkGate` opens links one at a time and gives up after 10 s, because an open question of macOS blocks the thread that asked, and four such threads stop the server.
- **How much**: One more path lookup for each project. A drive that is not mounted takes its projects off the list until it is back. The same holds for a drive that macOS has not allowed `node` to read yet.
