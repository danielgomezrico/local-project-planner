# Published page features

The page on GitHub Pages, and who may use the local server.

## Publish the page

- **Id**: `published-page.deploy`
- **What**: `make deploy` publishes the page on GitHub Pages. It holds no tickets and reads them from the server on the computer that opens it. When that server does not answer, the page says how to start it.
- **State**: ready
- **Where**: `scripts/deploy/page.mjs`, `scripts/seo/ping.mjs`, `packages/web/vite.config.ts`, `packages/web/tsconfig.json`, `packages/shared/src/published-page.ts`, `packages/web/src/wiring/app-container.ts`, `packages/web/src/adapters/realtime-client-adapter.ts`
- **Tests**: `packages/web/test/published-client.test.ts` "says how to start the local server when it does not answer", `packages/web/test/page.test.ts` "keeps project, view and ticket in the address, and Back returns to them"
- **Spec**: [Published page](../published-page.md#tickets-never-leave-the-computer)

## Refuse other sites

- **Id**: `published-page.access`
- **What**: The local server answers only its own page and the published page. Agents start only from its own page.
- **State**: ready
- **Where**: `packages/server/src/adapters/request-access.ts`, `packages/server/src/adapters/http-realtime-bus.ts`, `packages/server/src/server.ts`, `packages/server/src/cli.ts`
- **Tests**: `packages/server/test/request-access.test.ts` "refuses another site, and a foreign name that points to this computer", `packages/server/test/request-access.test.ts` "applies the same check to the live connection", `packages/server/test/request-access.test.ts` "starts an agent for its own page and never for the published page"
- **Spec**: [Published page](../published-page.md#only-our-own-page-may-talk-to-the-local-server)

## Keep private names private

- **Id**: `published-page.private-names`
- **What**: Private names of this computer become sample names in the saved tickets, and a push that holds one is refused.
- **State**: ready
- **Where**: `scripts/privacy/private-names.mjs`, `scripts/privacy/clean.mjs`, `scripts/privacy/check-push.mjs`
- **Tests**: `scripts/privacy/privacy.e2e.test.mjs` "become sample names in the saved tickets, as whole words and the longest first", `scripts/privacy/privacy.e2e.test.mjs` "stop a push in a file, a message or an older commit, and not what is public already"
- **Spec**: [Published page](../published-page.md#private-names-stay-on-the-computer)
