#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

fail() {
  echo "setup: $1" >&2
  exit 1
}

nvm="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
[ -s "$nvm" ] || fail "install nvm first: https://github.com/nvm-sh/nvm"
command -v uv >/dev/null || fail "install uv first: brew install uv"
command -v pnpm >/dev/null || fail "install pnpm first: brew install pnpm"
command -v rg >/dev/null || fail "install ripgrep first: brew install ripgrep"

set +u
. "$nvm" --no-use
nvm install >/dev/null
set -u
uv venv --quiet --allow-existing --managed-python
CI=true pnpm install --frozen-lockfile
git config core.hooksPath .githooks

export BD_DOLT_AUTO_PUSH=false
if ! command -v bd >/dev/null; then
  echo "No bd here: the tickets stay in .beads/issues.jsonl. Install it to work with them."
elif ! bd list >/dev/null 2>&1; then
  bd init --from-jsonl --stealth -p bv
fi
echo "Ready: Node $(cat .nvmrc), Python $(cat .python-version), $(pnpm --version) of pnpm."
