#!/usr/bin/env python3
import json
import subprocess
import sys
from pathlib import Path


def edited_file(payload: dict, root: Path) -> str | None:
    raw = payload.get("tool_input", {}).get("file_path")
    if not raw:
        return None
    path = Path(raw).resolve()
    if not path.is_file() or not path.is_relative_to(root):
        return None
    rel = path.relative_to(root).as_posix()
    ignored = subprocess.run(["git", "check-ignore", "-q", rel], cwd=root, check=False).returncode == 0
    return None if ignored else rel


def repository_of(raw: str) -> Path | None:
    done = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"], cwd=Path(raw).parent, capture_output=True, text=True, check=False
    )
    return Path(done.stdout.strip()) if done.returncode == 0 else None


def main() -> int:
    payload = json.load(sys.stdin)
    raw = payload.get("tool_input", {}).get("file_path")
    if not raw or not Path(raw).parent.is_dir():
        return 0
    root = repository_of(raw)
    if root is None or not (root / "tools/ai/rules/__main__.py").is_file():
        return 0
    rel = edited_file(payload, root)
    if rel is None:
        return 0
    done = subprocess.run(
        [sys.executable, "tools/ai/rules", "quick", rel], cwd=root, capture_output=True, text=True, check=False
    )
    if done.returncode != 0:
        print(done.stdout + done.stderr, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
