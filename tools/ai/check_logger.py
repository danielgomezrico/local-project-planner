#!/usr/bin/env python3
import re
import sys
from pathlib import Path

CONSOLE_RE = re.compile(r"\bconsole\.(log|warn|error|info|debug)\s*\(")
PREFIXED_LOGGER_RE = re.compile(r"\b[Ll]ogger\.(d|w|e|debug|warn|error)\s*\(")


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(Path(".").glob("packages/*/src/**/*.ts")) + list(Path(".").glob("packages/*/src/**/*.tsx"))
    )
    findings: list[str] = []
    for path in targets:
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        rel = path.as_posix()
        if rel == "packages/shared/src/logger/index.ts":
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if CONSOLE_RE.search(line):
                findings.append(f"{rel}:{lineno}: raw console call forbidden (use bare d/w/e from @local-project-planner/shared)")
            if PREFIXED_LOGGER_RE.search(line):
                findings.append(f"{rel}:{lineno}: prefixed logger call forbidden (call bare d/w/e directly)")
    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
