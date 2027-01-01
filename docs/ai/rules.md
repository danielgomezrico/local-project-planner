# Rules of this repository

Generated from `tools/ai/rules.json` by `rules render`. Edit the ledger, not this file.

## decisions-are-queryable

Each decision is recorded with its reason, and a command answers why a file is the way it is.

- **decisions-specs-check** (checked by a tool): Record architectural reasons in docs/specs/*.md using the 7-label decision format and keep Where symbols and feature files in sync. Why: Agents query make specs_ask and make specs_why instead of guessing why code is shaped as it is.

  Wrong, `docs/specs/probe_bad.md`:

  ```md
  # Probe

  ## Decisions

  ### Missing file

  - **What:** Test
  - **Why:** Test
  - **Who:** dan
  - **When:** 2026-12-30, accepted
  - **Where:** `packages/shared/src/nonexistent_probe.ts`
  - **How:** Test
  - **How much:** Zero
  ```

  Right, `docs/specs/probe_good.md`:

  ```md
  # Probe

  ## Decisions

  ### Valid ref

  - **What:** Test
  - **Why:** Test
  - **Who:** dan
  - **When:** 2026-12-30, accepted
  - **Where:** `packages/shared/src/domain.ts` (`WorkItemNode`)
  - **How:** Test
  - **How much:** Zero
  ```

## tasks-follow-specs

Work is tracked in beads in the root of the repository, and its export is committed. Each open task names the spec entry that it makes true, and a command answers what is done and what is missing for a spec.

- **tasks-linked-to-specs** (checked by a tool): Track work in beads (.beads/issues.jsonl committed via make tasks_save) and link every open non-chore task with --spec-id. Why: Keeps work items tied to verifiable spec anchors instead of drifting TODO lists.

## tasks-hold-their-plan

Each ticket, epic and milestone holds its plan in 5W2H, all seven labels, from the moment it is filed. It is short, and it is corrected when the work went another way.

- **task-has-plan** (checked by a tool): Write all seven labels of 5W2H in the description of a ticket when you file it, one short line each, then make tasks_save. The skill track-work has the form. Why: The next agent starts cold from the ticket.

## tickets-name-their-concept

Each ticket, epic and milestone has a conventional commit as its title, always with its scope, and the scope is a concept of the domain that has a spec. One command lists all that happened to a concept, oldest first. A skill in the repository holds the rules of tickets.

- **ticket-names-concept** (checked by a tool): Title a ticket as <type>(<scope>): <description>. The scope is the name of a spec in docs/specs; write the spec of a new concept first. Why: One search for a scope then tells the whole story of a concept, tickets and commits together.

## commits-name-their-task

Each commit is a conventional commit, always with its scope, and its first line ends with the id of its beads task: <type>(<scope>): <description> (<task id>). One command goes from a task to its plan and its commits.

- **commit-names-task** (checked by a tool): Write `<type>(<scope>): <description> (<task id>)` as the first line of a commit. Why: From a line of code to the plan of its change in two commands.

  Wrong, `tools/ai/commit-sample.txt`:

  ```txt
  fix: keep the order
  ```

  Right, `tools/ai/commit-sample.txt`:

  ```txt
  fix(projects): keep the order (bv-2nu)
  ```

## project-says-what-it-is

project.yaml in the root says what the project is, its status, its platforms and each place where it runs, in the one format of all projects. It changes in the same commit that first deploys, moves or retires something. Nothing else repeats it.

- **project-file** (checked by a tool): Say in project.yaml what the project is, its status, its platforms and where it runs, and nowhere else. Change it in the commit that deploys, moves or retires something. Why: Two copies of a status drift, and then nobody knows if people can use the product.

## one-makefile

A Makefile in the root is the only door to the project, whatever its platform, language or framework: people, agents, hooks, CI and any other automation use it. The standard commands have the same name and the same meaning in all projects: run starts the product on this machine, test runs all tests or only the named ones, install puts on this machine the release build that deploy ships, deploy sends all of it to production. The rest is <thing>_<mode>, thing first: test_unit, deploy_staging. The bare thing does all of it. Each has a help text, and longer work is in a script.

- **makefile-only-door** (checked by a tool): Expose every project command in the root Makefile using <thing>_<mode> with ## help text, and route hooks and CI through make. Why: One predictable command interface across repositories prevents agents from guessing ad-hoc scripts.

## automated-processes

Every process of the project is one command that an agent can run from start to end: setup of a new machine, run, build, tests, data migration, dependency updates, release, deploy, rollback, logs. No prompt, no step by hand, safe to run twice, exit code 0 only when it worked, and the last lines say what happened.

- **automated-processes-makefile** (checked by a tool): Keep setup, build, run, install, test, and clean automated as non-interactive Makefile targets. Why: Every lifecycle process must be reproducible by an agent without manual steps.

## deploy-through-make

Every deploy, release and publication is a make command that holds all its steps. CI, scheduled jobs and other scripts only call it, so everybody takes the same way to production.

- **deploy-only-with-make** (checked by a tool): Change the published page only with make deploy and make deploy_rollback. Their steps are in scripts/deploy/; CI, a hook or another script calls make and nothing else. Why: A second way to production skips the test of the live page and the way back.

  Wrong, `scripts/probe-note.sh`:

  ```sh
  #!/usr/bin/env bash
  git push origin gh-pages
  ```

  Wrong, `.github/workflows/probe.yml`:

  ```yml
  jobs:
    ship:
      steps:
        - run: pnpm build
  ```

  Right, `scripts/probe-note.sh`:

  ```sh
  #!/usr/bin/env bash
  make deploy
  ```

  Right, `.github/workflows/probe.yml`:

  ```yml
  jobs:
    ship:
      steps:
        - run: make deploy
  ```

## fixed-versions

Everything that the product is built from has one exact version in git: direct dependencies in the manifest, the rest in the lock file, and also the runtime, the SDK, the tools, the actions of CI and the base images. setup, CI and deploy take just those, and fail when manifest and lock file differ. A version changes only through make deps_update, in a commit of its own that passed make check.

- **exact-versions** (checked by a tool): Write one exact version, and let only make deps_update move it. A package, an action of CI or a tool with a range, with latest or outside the lock file is refused. Why: The same commit then builds the same product on each machine, and an update is a change that somebody can see and undo.

  Wrong, `scripts/probe-note.sh`:

  ```sh
  #!/usr/bin/env bash
  npx cowsay hi
  ```

  Right, `scripts/probe-note.sh`:

  ```sh
  #!/usr/bin/env bash
  pnpm install --frozen-lockfile
  ```

## managed-toolchain

Where the stack has a living version manager for its runtime, SDK or package manager, the project uses it. One file in git holds the version, setup installs it, and every make command runs through it.

- **managed-runtimes** (checked by a tool): Start Node and Python in the Makefile as $(NODE) and $(PYTHON). Their versions are in .nvmrc and .python-version, the one of pnpm in package.json, and in no other file; make setup installs them. Why: The Node of a machine is another one after each upgrade of that machine.

  Wrong, `.tool-versions`:

  ```
  nodejs 22.0.0
  ```

## announced-landing

Search engines know each public web page that is deployed. When the new version is live, make deploy runs make seo_ping, which sends every public address to IndexNow. The site and its sitemap are in the webmaster consoles of Google, Bing, Yandex and Naver.

- **landing-is-announced** (checked by a tool): End make deploy with make seo_ping, which sends each address of the live sitemap to IndexNow. Each public address of project.yaml is in packages/web/public/sitemap.xml, and scripts/seo/consoles.json has the date or the open ticket of each webmaster console. Why: A search engine that nobody tells finds a new page weeks later.

## managed-variables

Every environment variable and key comes from a variable manager: the one that the project uses, else 1Password. The repository holds only names and references. One script starts the process with its values, through a service account and with nobody to approve, and no agent sees one. One list in the repository names each variable, what it is for and where it lives.

- **managed-variables-and-vault** (checked by a tool): Declare every environment variable in config/variables.json, store only op://proj-beads-visualizer/... references in config/variables.env.ref, never create .env files, and invoke op only inside scripts/secrets-run.sh. Why: Prevents secret leaks, undeclared config drift, and cross-vault access.

  Wrong, `packages/server/src/probe_env.ts`:

  ```ts
  export const x = process.env.UNDECLARED_PROBE_KEY;
  ```

  Right, `packages/server/src/probe_env.ts`:

  ```ts
  export const x = process.env.PORT;
  ```

## project-vault-only

Each project has its own vault in the manager, named proj-<project>, and one file of the repository holds that name. Agents use only that one. The machine identity of the agents may be shared by all projects, but it opens vaults with the prefix proj- only: a personal or private vault is out of its reach.

- **project-vault-scoping** (checked by a tool): Scope all 1Password references strictly to the proj-beads-visualizer vault declared in config/vault.txt. Why: Ensures agent service accounts never reference personal or sibling-project vaults.

## readers-see-source

Git, search, the code graph and each other tool that lists the files for an agent see all the source and nothing else: no secret, no local state, no build output, no bulk that nobody searches. What git must ignore is ignored by the repository and not by the machine of one person. Agents are denied the secrets.

- **readers-see-source** (checked by a tool): Keep .gitignore, .rgignore, .gitnexusignore, and .claude/settings.json aligned so every reader sees source and hides secrets and lockfile bulk. Why: Hidden source causes false dead-code claims; visible bulk wastes context tokens.

## fast-feedback

make check checks everything and make check_quick only the changed files. Hooks and CI run them. Each message says how to fix the problem.

- **fast-feedback-hooks-and-ci** (checked by a tool): Wire make check into .githooks/pre-push and .github/workflows/ci.yml and expose make check_quick. Why: Checks run automatically on every edit, push, and pull request.

## one-format

One tool formats everything, with no choice left to the writer. Its options are the ones that cost the fewest tokens without a loss of agent success.

- **biome-format** (checked by a tool): Format all TypeScript and TSX files with Biome (make format). Why: Single deterministic formatter with 2-space indent, single quotes, and no trailing commas minimizes token overhead and diff noise.

  Wrong, `packages/shared/src/probe_fmt.ts`:

  ```ts
  export const   a=1
  ```

  Right, `packages/shared/src/probe_fmt.ts`:

  ```ts
  export const a = 1;
  ```

## no-comments

Code has no comments. Names, types and tests say it. A reason moves to a decision, a described behavior moves to a test, before the comment goes.

- **no-code-comments** (checked by a tool): Keep source files free of comments; move non-obvious reasons to docs/specs/*.md and behavior guarantees to tests. Why: Comments rot silently while decision specs and tests are verified automatically.

  Wrong, `packages/shared/src/probe_comment.ts`:

  ```ts
  // explaining obvious code
  export const x = 1;
  ```

  Right, `packages/shared/src/probe_comment.ts`:

  ```ts
  export const x = 1;
  ```

## static-analysis

The strictest static analysis and type checks that the stack offers run as errors. Suppressions are counted.

- **biome-lint-and-tsc** (checked by a tool): Keep Biome lint rules and strict TypeScript type checks passing with zero errors. Why: Catches type errors, unused code, unsafe any, and accessibility defects before runtime.

  Wrong, `packages/shared/src/probe_lint.ts`:

  ```ts
  export const bad: any = 1;
  ```

  Right, `packages/shared/src/probe_lint.ts`:

  ```ts
  export const good: number = 1;
  ```

- **no-suppressions** (checked by a tool): Do not add @ts-ignore, @ts-expect-error, biome-ignore, or eslint-disable suppressions. Why: Suppressions hide defects from static analysis.

  Wrong, `packages/shared/src/probe_sup.ts`:

  ```ts
  // @ts-ignore
  export const x = 1;
  ```

  Right, `packages/shared/src/probe_sup.ts`:

  ```ts
  export const x = 1;
  ```

## strict-layers

Each layer of the chosen architecture has one written responsibility and may use only the layer next to it. Two exceptions, both named in the table: the wiring sees all, and the logger is seen by all. An automatic test proves it, with a third-party architecture-test library when the stack has a living one.

- **strict-layer-boundaries** (checked by a tool): Every source file must belong to a layer in tools/ai/layers.json and import only allowed neighbor layers with zero cycles. Why: Keeps dependency direction unidirectional and prevents architectural decay.

  Wrong, `packages/shared/src/logger/probe_layer.ts`:

  ```ts
  import { computeGraphAnalytics } from '../graph-analytics.js';
  export const x = computeGraphAnalytics;
  ```

  Right, `packages/shared/src/logger/probe_layer.ts`:

  ```ts
  export const x = 'ok';
  ```

## wrapped-dependencies

Each third-party library, and each platform interface for network, storage and navigation, is used in one wrapper of ours and nowhere else. Its types do not leave the wrapper, so tests can replace it and an update or a change of library edits one place. Test libraries have their wrappers in the test support folder.

- **wrapped-third-party-deps** (checked by a tool): Import third-party libraries and child_process only inside */adapters/*. Why: Isolates vendor APIs so tests can fake them and library upgrades touch one file.

  Wrong, `packages/server/src/services/probe_wrap.ts`:

  ```ts
  import { spawn } from 'node:child_process';
  export const s = spawn;
  ```

  Right, `packages/server/src/services/probe_wrap.ts`:

  ```ts
  export const s = 'wrapped';
  ```

## dependency-injection

Any code gets the instance it needs from one dependency injection container, a library or framework of the stack, and a test replaces any instance in one line. Everything is wired in one place.

- **di-container-wiring** (checked by a tool): Construct adapters only in wiring/ and resolve them from ServiceContainer so tests can override any dependency in one line. Why: Eliminates module-level singletons and keeps components testable in isolation.

  Wrong, `packages/web/src/components/probe_di.ts`:

  ```ts
  import { BrowserRealtimeClient } from "../adapters/realtime-client-adapter.js";
  export const c = new BrowserRealtimeClient();
  ```

  Right, `packages/web/src/components/probe_di.ts`:

  ```ts
  export const c = "resolved-from-container";
  ```

## short-logger

One logger of ours, called by bare name from anywhere: d(...) for debug, w(...) for warning, e(...) for error. No class or object before the name. Where the lines go is decided in one place.

- **bare-short-logger** (checked by a tool): Use bare d(...), w(...), e(...) from @beads-viz/shared instead of console.* or prefixed logger calls. Why: Centralizes log routing in one configurable sink without noisy prefixes.

  Wrong, `packages/server/src/services/probe_log.ts`:

  ```ts
  console.log('hi');
  ```

  Right, `packages/server/src/services/probe_log.ts`:

  ```ts
  import { d } from '@beads-viz/shared';
  d('hi');
  ```

## typed-router

One router of ours does all navigation. It receives a page object, and that object has the parameters that its page requires, so a missing one does not compile or fails the type check. A navigation library, if any, stays inside.

- **typed-page-address** (checked by a tool): Navigate only with a Page object through useAddress. Page is a union in packages/shared/src/page-address.ts, so a page without its parameters does not compile. Why: An address written as text breaks Back and saved links without a word when a parameter changes.

  Wrong, `packages/web/src/components/probe_router.ts`:

  ```ts
  export const open = () => window.history.pushState(null, '', '?project=alpha');
  ```

  Right, `packages/web/src/components/probe_router.ts`:

  ```ts
  import type { Page } from '@beads-viz/shared';
  export const open = (navigate: (page: Page) => void) =>
    navigate({ name: 'project', projectId: 'alpha', view: 'board' });
  ```

## detachable-analytics

All product events go through one analytics abstraction with typed events. It sends to a list of services that share one interface; attaching or detaching a service is one line in the wiring. A service that fails never breaks the app or the other services.

- Exempt: Local single-user developer CLI/workbench running on 127.0.0.1 with no product analytics or telemetry.

## detachable-monitoring

All errors, crashes and performance signals go through one monitoring abstraction. It sends to a list of services that share one interface; attaching or detaching a service is one line in the wiring. A service that fails never breaks the app or the other services.

- **detachable-monitoring-contract** (checked by a tool): Route errors through reportError/MonitoringSink so attaching or detaching a sink is one line and failing sinks never break callers. Why: Guarantees fault-isolated observability across sinks.

## small-changes

A usual change stays in few files, and an agent can read all that it needs for it in one go.

- **max-file-lines** (checked by a tool): Keep source files at or below 550 lines so an agent can read a module in one turn. Why: Large files increase context cost and coupling.

  Right, `packages/shared/src/probe_big.ts`:

  ```ts
  export const a = 1;
  ```

## object-mothers

Test data comes from Object Mothers. A test states only the values that it asserts on.

- **object-mothers-contract** (checked by a tool): Build domain test fixtures via WorkspaceMother so tests state only the fields under assertion. Why: Keeps tests concise and resilient to domain model evolution.

## one-subject

One subject factory in each test file builds the code under test with its fakes.

- **one-subject-factory** (checked by a tool): Define one subject(...) factory per test file to construct the code under test with its fakes. Why: Centralizes test setup so constructor changes edit one function per test file.

  Wrong, `packages/shared/test/probe_subj.test.ts`:

  ```ts
  import { it } from "vitest";
  it("x", () => {});
  ```

  Right, `packages/shared/test/probe_subj.test.ts`:

  ```ts
  import { it } from "vitest";
  function subject() { return 1; }
  it("x", () => { subject(); });
  ```

## no-sleeps

No test waits on real time, ever. Async code runs on simulated time that the test moves.

- **no-sleeps-in-tests** (checked by a tool): Never use setTimeout or sleep waits inside tests; drive async flows deterministically. Why: Fixed sleeps make suites flaky and slow.

  Wrong, `packages/shared/test/probe_sleep.test.ts`:

  ```ts
  export const w = () => new Promise((r) => setTimeout(r, 100));
  ```

  Right, `packages/shared/test/probe_sleep.test.ts`:

  ```ts
  export const w = () => Promise.resolve();
  ```

## property-tests

Pure rules have property-based tests, each with one concrete example as anchor. Generators live in the mothers.

- **property-tests-on-pure-rules** (checked by a tool): Cover pure domain rules with fast-check property-based tests and a concrete anchor example. Why: Finds edge cases in DAG analytics that hand-written examples miss.

## tests-catch-regressions

Tests fail when behavior breaks. Changed code is checked by breaking it on purpose. Accepted tests do not change to make code pass.

- **no-skipped-or-focused-tests** (checked by a tool): Never commit .skip or .only in tests. Why: Skipped or focused tests silently disable regression coverage.

  Wrong, `packages/shared/test/probe_skip.test.ts`:

  ```ts
  import { it } from 'vitest';
  it.skip('x', () => {});
  ```

  Right, `packages/shared/test/probe_skip.test.ts`:

  ```ts
  import { it } from 'vitest';
  it('x', () => {});
  ```

## fast-unit-tests

Unit tests give an answer in seconds. The runner is the fastest living one of the stack: warm workers, incremental compile, all cores, failed tests first, only the affected tests on request.

- **fast-unit-test-budget** (checked by a tool): Keep make test_unit fast (under 15s) by excluding slow external-process integration tests from the unit target. Why: Sub-second feedback lets agents iterate and verify on every edit.

  Wrong, `packages/shared/test/probe_fail.test.ts`:

  ```ts
  import { expect, it } from "vitest";
  it("fails", () => { expect(1).toBe(2); });
  ```

  Right, `packages/shared/test/probe_fail.test.ts`:

  ```ts
  import { expect, it } from "vitest";
  it("passes", () => { expect(1).toBe(1); });
  ```

## ui-robots

End-to-end scenarios speak the language of the user through robots. Only robots know the screen.

- **e2e-uses-robots** (checked by a tool): Write E2E scenarios in user language through VisualizerRobot rather than raw transport or selector calls. Why: Decouples scenarios from UI/transport mechanics.

## two-e2e-modes

The same end-to-end scenarios run against a mocked backend and against a real one, chosen by one switch.

- **dual-mode-e2e-switch** (checked by a tool): Run the same E2E scenarios against mock (make test_e2e) and real (make test_e2e_real) backends via E2E_MODE. Why: Proves mock and real implementations honor the same behavior.

## light-e2e

End-to-end tests run with no window: a headless browser, a headless emulator or a plain process. Several runs work at the same time, each with its own port, data and session.

- **light-parallel-e2e** (checked by a tool): Run E2E headless on ephemeral port: 0 with isolated mkdtemp state so parallel runs never collide. Why: Allows concurrent agent test runs without port or file contention.

## efficient-wire

Client and backend exchange the fewest bytes and round trips, over a typed contract. The format is chosen by measuring the real payloads of this product.

- **wire-payload-budget** (checked by a tool): Keep serialized and gzipped multi-project snapshot payloads within the measured wire budget. Why: Prevents payload bloat across WebSocket snapshot pushes.

## one-instruction-file

CLAUDE.md in the root holds the guidelines. AGENTS.md is next to it, in git, and only points to it, so every agent tool starts from the same text.

- **one-instruction-file** (checked by a tool): Write a guideline for agents in CLAUDE.md. AGENTS.md only points to it. Why: Two files of rules say different things after a month.

## true-instructions

The instruction files of agents hold only commands, prohibitions and surprises, and all of it is true.

- **verified-agent-instructions** (checked by a tool): Name in CLAUDE.md only commands and files that exist. Why: Stale instruction files mislead agents and waste context tokens.
