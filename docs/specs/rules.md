# Rules of the repository

How this repository keeps itself safe to change: one Makefile, a ledger of rules that are proven to work (`tools/ai/rules.json`, readable in `docs/ai/rules.md`), specs that answer why, and tickets that hold the plan.

## Decisions

### The engines are copies and are never edited here

- **What**: `tools/ai/rules`, `tools/ai/specs`, `tools/ai/ignores.py` and `tools/ai/graph_files.py` are copies of the plugin ai-architecture. A fault is repaired in the plugin, and then copied.
- **Why**: A repair that was made only here came back as a fault with the next copy (bv-2nu).
- **Who**: dan, and the agents that refresh the rules.
- **When**: 2026-12-31, accepted
- **Where**: `tools/ai/rules/`, `tools/ai/specs/`, `tools/ai/ignores.py`, `tools/ai/graph_files.py`
- **How**: The skill evolve-ai-rules compares and copies them. Checks that only this repository needs are the files `tools/ai/check_*.py`.
- **How much**: Each copy makes every proof old: `make rules_prove` after the commit.

### A test command fails when it ran nothing

- **What**: `make test`, `test_unit` and `test_e2e` take `ONLY` with a part of a file name or of the name of a test, and fail when no test ran.
- **Why**: The runner ends with 0 when a name matches nothing, so a typing mistake looked like a green test. The list of unit tests in the Makefile was written by hand, and a new file that nobody added never ran.
- **Who**: Agents that run one test after each step.
- **When**: 2026-12-31, accepted
- **Where**: `scripts/test/run.mjs`, `scripts/test/pick.mjs` (`pick`, `verdict`), `vitest.config.mjs`
- **How**: `vitest.config.mjs` finds the files of each suite by their name: `*.e2e.test.ts` is a scenario, `*.real.test.ts` needs another program, the rest is a unit test. The runner counts the tests in the JSON report.
- **How much**: One small script around the runner.

### One file holds each version, and nvm gives the Node

- **What**: `.nvmrc`, `.python-version`, `packageManager` in `package.json` and the lock file hold every version. `make` starts Node from the folder of nvm and Python from `.venv`, also when the shell has others.
- **Why**: The packages had ranges, and `make` took the Node of the shell, so two machines could build two products. nvm stays because macOS gave the access to the external drive to the Node in that folder; another manager would bring another Node, and the question of macOS again.
- **Who**: dan, and each agent that builds.
- **When**: 2026-12-31, accepted
- **Where**: `Makefile`, `scripts/setup/setup.sh`, `scripts/deps/update.mjs` (`updateNode`, `updateActions`), `tools/ai/check_versions.py` (`toolchain_problems`)
- **How**: `make setup` installs all of it. pnpm stops when the packages are not those of the lock file (`verifyDepsBeforeRun`). Only `make deps_update` moves a version.
- **How much**: A new worktree needs `make setup` once. After a new Node, macOS asks again for the access to the drive. The runner-up was `devEngines` of pnpm.

### A check reads every file that its rule speaks of

- **What**: The checks for layers, wrappers, injection, comments and tests read the syntax tree of TypeScript, for each file that git knows. No check has a list of files to skip, and none looks at one file by name.
- **Why**: Five checks read one fixed file, three files were skipped by name, and the check of the layers did not see an import over several lines. They were green while eight objects were made by hand and five files of rules had no property.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `tools/ai/source.mjs` (`listFiles`, `importsOf`, `commentsOf`), `tools/ai/check_layers.mjs`, `tools/ai/check_tests.mjs`, `tools/ai/repo_files.py` (`listed`)
- **How**: TypeScript is already a package of the repository, so its parser costs nothing new. What is not TypeScript is read as text.
- **How much**: A property must name a rule of each file, but the check does not know if it is a good one; the rule about mutants looks at that.

### Changed rules are broken on purpose

- **What**: `make check` breaks each changed line of the rules in `packages/shared/src` with Stryker, and is red when all tests stay green. `make test_mutation` does it with all lines, or with one file by `ONLY`, and then lists what no test sees.
- **Why**: A green test says nothing about a rule that it does not look at. The first run found 544 such changes.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `tools/ai/check_mutants.mjs` (`changedLines`, `survivors`), `packages/shared/stryker.config.json`, `packages/shared/vitest.mutation.config.mjs`
- **How**: Stryker runs inside the package, because its copy of the repository has no packages of a workspace. Its plugin is named by path, because pnpm hides it from Stryker.
- **How much**: Only changed lines, so old gaps stay until somebody touches them or closes their ticket. Adapters and screens stay out. A change of tests alone breaks nothing in `make check`: measure it with `make test_mutation ONLY="<file>"`.

### The time of the unit tests is their own time

- **What**: All unit tests have 15 s: the main thread of Vitest and its busiest worker. Each test file has 4 s. What they compute counts, and what they wait for while the tests run. The time on the clock is only printed. Vitest itself stops a unit test only when it hangs, after 30 s.
- **Why**: On 2027-01-01 the clock said 31.4 s on a busy Mac, for a suite that takes 3 s of its own, and that stopped a deploy. In a slower run the 5 s of Vitest stopped five healthy tests that start `git`.
- **Who**: dan
- **When**: 2027-01-01, accepted
- **Where**: `tools/ai/check_unit_time.py` (`rows_of`, `measure_alone`), `tools/ai/own_time_of_file.mjs`, `tools/ai/own_time_of_main.mjs`, `vitest.config.mjs`
- **How**: With `OWN_TIMES` set, each test file writes the processor time and the idle time of its worker. A file over its limit runs up to two times alone and the smallest time counts: a wait for another program grows on a busy Mac, and a slow file is slow each time.
- **How much**: 4 s for a file is less than the 5 s that one test had. Without the check, a slow test is stopped only after 30 s. Waiting while a test file loads is not counted, only its processor time.
