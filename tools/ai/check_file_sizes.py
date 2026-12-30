#!/usr/bin/env python3
import sys
from pathlib import Path

MAX_LINES = 550


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(Path(".").glob("packages/*/src/**/*.ts")) + list(Path(".").glob("packages/*/src/**/*.tsx"))
    )
    findings: list[str] = []
    for path in targets:
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        lines = path.read_text(encoding="utf-8").splitlines()
        if len(lines) > MAX_LINES:
            findings.append(f"{path.as_posix()}:1: file has {len(lines)} lines (max {MAX_LINES})")
    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
