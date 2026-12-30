#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REF_FILE="${REPO_DIR}/config/variables.env.ref"
VAULT_FILE="${REPO_DIR}/config/vault.txt"

if [[ $# -eq 0 ]]; then
  echo "Usage: scripts/secrets-run.sh <command...>" >&2
  exit 2
fi

if [[ ! -f "$REF_FILE" || ! -f "$VAULT_FILE" ]]; then
  echo "Missing config/variables.env.ref or config/vault.txt" >&2
  exit 1
fi

VAULT_NAME="$(tr -d '[:space:]' < "$VAULT_FILE")"
if [[ "$VAULT_NAME" != proj-* ]]; then
  echo "Vault name must start with proj- (got: ${VAULT_NAME})" >&2
  exit 1
fi

if ! command -v op >/dev/null 2>&1; then
  echo "1Password CLI (op) not found in PATH" >&2
  exit 1
fi

exec op run --no-masking=false --env-file="$REF_FILE" -- "$@"
