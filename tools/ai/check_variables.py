#!/usr/bin/env python3
import json
import re
from pathlib import Path

ENV_READ_RE = re.compile(r"\bprocess\.env\.([A-Z][A-Z0-9_]+)\b")
OP_URI_RE = re.compile(r"op://([^/\s'\"]+)")
OP_CALL_RE = re.compile(r"(?:^|[\s;|&])op\s+(?:run|read|item|vault|signin)\b")
OS_BUILTINS = {"HOME", "PATH", "USER", "NODE_ENV", "CI"}
SKIP_DIRS = {".git", ".worktrees", ".worktree", ".agents", ".claude", "node_modules", "dist"}


def main() -> int:
    findings: list[str] = []
    vault_path = Path("config/vault.txt")
    vars_path = Path("config/variables.json")
    ref_path = Path("config/variables.env.ref")

    if not vault_path.is_file():
        print("config/vault.txt:1: missing project vault file")
        return 1
    vault_name = vault_path.read_text(encoding="utf-8").strip()
    if not vault_name.startswith("proj-"):
        findings.append(f"config/vault.txt:1: vault name '{vault_name}' must start with 'proj-'")

    if not vars_path.is_file():
        print("config/variables.json:1: missing variable registry")
        return 1
    registry = json.loads(vars_path.read_text(encoding="utf-8"))
    declared = {entry["name"] for entry in registry.get("variables", [])}
    if registry.get("vault") != vault_name:
        findings.append(f"config/variables.json:1: vault '{registry.get('vault')}' does not match config/vault.txt '{vault_name}'")

    # Check for real .env or .env.* files in repo (not .env-* metadata)
    for item in Path(".").rglob("*"):
        if any(part in SKIP_DIRS for part in item.parts):
            continue
        if item.is_file() and (item.name == ".env" or item.name.startswith(".env.")):
            findings.append(f"{item.as_posix()}:1: committed or local env file forbidden (use config/variables.env.ref)")

    # Check op:// vault references in ref file & registry
    for check_file in [ref_path, vars_path]:
        if not check_file.is_file():
            continue
        for lineno, line in enumerate(check_file.read_text(encoding="utf-8").splitlines(), 1):
            for match in OP_URI_RE.finditer(line):
                found_vault = match.group(1)
                if found_vault != vault_name or not found_vault.startswith("proj-"):
                    findings.append(
                        f"{check_file.as_posix()}:{lineno}: op:// reference must target '{vault_name}', got '{found_vault}'"
                    )

    # Check all process.env.<NAME> reads are declared
    for src in sorted(
        list(Path(".").glob("packages/*/src/**/*.ts")) + list(Path(".").glob("packages/*/src/**/*.tsx"))
    ):
        for lineno, line in enumerate(src.read_text(encoding="utf-8").splitlines(), 1):
            for match in ENV_READ_RE.finditer(line):
                var = match.group(1)
                if var not in declared and var not in OS_BUILTINS:
                    findings.append(f"{src.as_posix()}:{lineno}: undeclared environment variable '{var}' (add to config/variables.json)")

    # Ensure op CLI is only invoked inside scripts/secrets-run.sh
    for script in sorted(
        list(Path(".").glob("scripts/*"))
        + list(Path(".").glob("packages/*/src/**/*.ts"))
        + list(Path(".").glob("packages/*/src/**/*.tsx"))
    ):
        rel = script.as_posix()
        if rel == "scripts/secrets-run.sh" or not script.is_file():
            continue
        for lineno, line in enumerate(script.read_text(encoding="utf-8").splitlines(), 1):
            if OP_CALL_RE.search(line):
                findings.append(f"{rel}:{lineno}: 1Password CLI call outside scripts/secrets-run.sh")

    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
