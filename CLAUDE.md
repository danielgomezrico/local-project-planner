# Local Project Planner

- Every command goes through `make`, in CI and scripts too; `make help` lists them. `run` starts it here, `test ONLY="…"` runs some tests, `install` puts the release build on this machine, `deploy` sends the page to production. After an edit: `make check_quick FILES="…"`. Done means `make check` passes (lints, `make check_change`, and tests). It says `NOT PROVEN` after you changed a rule, its config or a file in its `uses`: commit, `make rules_prove`, commit `tools/ai/proofs.json`.
- A new worktree needs `make setup` once. Versions are exact and change only with `make deps_update`.
- No check of any project runs `local-project-planner`: a description must not stop work. Run `make install` only when the user asks for it, from a commit that passed `make check`.
- Commits: `<type>(<scope>): <description> (<task id>)`, such as `fix(projects): keep the old order (bv-x1y)`. Always the scope, one task for each commit. `make tasks_show T=<id>` gives the plan and the commits of a task.
- Rules with their reasons, wrong and right samples: `docs/ai/rules.md`, from `tools/ai/rules.json`. Change a rule only with the skill `ai-architecture:evolve-ai-rules`.
- `project.yaml` holds status, platforms and deployments, and nothing else does. Change it in the commit that deploys, moves or retires something.
- Do not weaken a test, a rule, or a limit. When a test contradicts the spec, stop and say so.
- Variables and keys come from 1Password via `make secrets_run CMD="…"` (backed by `scripts/secrets-run.sh`), and only from the vault `proj-beads-visualizer` (`config/vault.txt`). Never open another vault, never print a value, never write a `.env` file. One is missing: say its name and stop.

## Why is the code like this?

- Ask before you read code or guess: `make specs_ask Q="…"` (ranked spec sections) and `make specs_why FILE=<path>` (decisions that govern a file).
- Code has no comments. A reason that the code cannot show is a decision entry in the spec of its area (`docs/specs/README.md`).
- A change that makes an entry wrong edits the entry in the same commit. `make check_change` checks the change.

## Tasks

- Tickets live in beads (`bd`), never in a Markdown list. Use the skill `track-work` (`.claude/skills/track-work/SKILL.md`) before you plan, file, start or close one, and before a final message that lists something open. Before you edit, the plan is in the ticket, in 5W2H.
- Start: `bd ready`, `bd update <id> --claim`. End: `bd close <id> --reason "…"`, `make tasks_save`, and the export goes in the same commit as the work.
