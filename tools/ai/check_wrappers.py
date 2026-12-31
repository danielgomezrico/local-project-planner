#!/usr/bin/env python3
import re
import sys
from pathlib import Path

WRAPPED_LIBS = (
    "@xyflow/react",
    "elkjs",
    "chokidar",
    "ws",
    "yaml",
    "zod",
    "lucide-react",
    "node:child_process",
)
IMPORT_PATTERNS = [
    (lib, re.compile(rf"""from\s+['"]{re.escape(lib)}(?:/[^'"]*)?['"]"""))
    for lib in WRAPPED_LIBS
]


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(Path(".").glob("packages/*/src/**/*.ts")) + list(Path(".").glob("packages/*/src/**/*.tsx"))
    )
    findings: list[str] = []
    for path in targets:
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        rel = path.as_posix()
        if "/adapters/" in rel:
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            for lib, pat in IMPORT_PATTERNS:
                if pat.search(line):
                    findings.append(f"{rel}:{lineno}: direct import of '{lib}' outside */adapters/*")
    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
