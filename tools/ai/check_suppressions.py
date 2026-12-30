#!/usr/bin/env python3
import re
import sys
from pathlib import Path

SUPPRESS_RE = re.compile(r"@ts-ignore|@ts-expect-error|biome-ignore|eslint-disable")


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(Path(".").glob("packages/*/src/**/*.ts")) + list(Path(".").glob("packages/*/src/**/*.tsx"))
    )
    findings: list[str] = []
    for path in targets:
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if SUPPRESS_RE.search(line):
                findings.append(f"{path.as_posix()}:{lineno}: lint/type suppression found")
    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
