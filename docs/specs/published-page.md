# Published page

`make deploy` puts the web page on GitHub Pages. The page holds only code: it reads the tickets from the server on the computer that opens it.

## Decisions

### Tickets never leave the computer

- **What**: The published page has no tickets. It reads them from `127.0.0.1:4310`, and its content policy lets it connect to nothing else.
- **Why**: GitHub Pages is public and static, and the tickets of private projects must stay on the computer.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/web/vite.config.ts` (`contentPolicy`), `packages/web/src/wiring/app-container.ts` (`createAppContainer`), `packages/shared/src/published-page.ts` (`LOCAL_SERVER_URL`)
- **How**: The build mode `pages` gives the client the address of the local server and writes the policy in the page. The project and the ticket are after the `#` of the address, which a browser never sends.
- **How much**: The page needs a running local server. Chrome asks once for access to apps on the device; Safari blocks the connection.

### Only our own page may talk to the local server

- **What**: The server answers its own page and the published page, and refuses any other site. Only its own page can start or stop an agent.
- **Why**: The server let every site in, so any page open in the browser could read all tickets and start an agent that edits files.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/server/src/adapters/request-access.ts` (`requestAccess`), `packages/server/src/adapters/http-realtime-bus.ts` (`NodeHttpRealtimeServer`), `packages/server/src/server.ts` (`startVisualizerServer`), `packages/shared/src/published-page.ts` (`PUBLISHED_PAGE_ORIGIN`)
- **How**: `requestAccess` compares `Origin` with `Host`, and accepts only an address, `localhost` or the local domain as `Host`, so a foreign name that points to this computer is refused. HTTP and WebSocket use the same check.
- **How much**: All GitHub Pages sites of the account share one origin, so each of them can read the tickets. That is why the published page cannot start agents.

### One public repository holds the page and the code

- **What**: `local-project-planner` on GitHub holds the code, the specs and the tickets on `main`, and the built page on `gh-pages`. Its licence, PolyForm Noncommercial, lets everybody use and change it without making money with it.
- **Why**: It is the repository that shows how to plan, track and build a project with AI, so the plan and its history are part of it. Before, it held only the built page, because the specs and the tickets named private projects.
- **Who**: dan
- **When**: 2027-01-01, accepted
- **Where**: `LICENSE`, `NOTICE`, `CONTRIBUTING.md`, `scripts/deploy/page.mjs` (`checkBuild`, `push`), `tools/ai/rules.json`
- **How**: `make build_page` builds. The script refuses a build with a path of the computer, a private name or no content policy, adds one commit to `gh-pages` with the private address that GitHub gives, and pushes it. The history before this day was rewritten once, with sample names for the private projects.
- **How much**: A ticket about a private project shows a sample name here. A deploy with no change pushes nothing.

### Private names stay on the computer

- **What**: `~/.config/local-project-planner/private.json` pairs each private name with a sample name. `make tasks_save` writes the sample names, and a push with a private name in a file, a message or an author is refused.
- **Why**: The tickets talk about other projects of the owner, and every later export would publish their names again. A list of the names in this repository would publish them too.
- **Who**: dan
- **When**: 2027-01-01, accepted
- **Where**: `scripts/privacy/private-names.mjs` (`privateNames`), `scripts/privacy/clean.mjs`, `scripts/privacy/check-push.mjs`, `.githooks/pre-push`
- **How**: A name counts only as a whole word, and the longest one wins. The push check reads each commit that the remote does not have, so a name that a later commit removes is found too.
- **How much**: A new private project needs its line in the file. A computer without the file checks nothing, and `git push --no-verify` goes around it.

### A red page goes back by itself

- **What**: `make deploy` compares each file of the live page with the build. When they are not the same in time, it puts the version before back and fails. `make deploy_rollback` does the same by hand, and `make deploy_status` says what is live.
- **Why**: The script only waited for the name of one file, so a broken page stayed until somebody saw it.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `scripts/deploy/page.mjs` (`isLive`, `goBack`, `versionBefore`)
- **How**: Each publication is one commit on `gh-pages`, and going back is a new commit with the old files, so nothing needs a forced push. Only a clean `main` is published, after `make check`.
- **How much**: GitHub needs some time to serve a new commit, so the way back also takes that time. The comparison does not run the page in a browser.

### Search engines hear of each new page

- **What**: The last step of `make deploy` sends each address of the live sitemap to IndexNow. Google does not take part there; it and the other consoles have a ticket.
- **Why**: Nobody found the page by searching.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `scripts/seo/ping.mjs`, `packages/web/public/sitemap.xml`, `scripts/seo/consoles.json`
- **How**: The key file is next to the page, because IndexNow accepts a key in a folder for the addresses in that folder, and the root of the account is another site. The key is public by design. Nothing is sent before the live key file answers.
- **How much**: One address. A wrong answer makes `make deploy` red although the page is live; `make seo_ping` sends again.
