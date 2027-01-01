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
