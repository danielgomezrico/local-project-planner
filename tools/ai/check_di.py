#!/usr/bin/env python3
import re
import sys
from pathlib import Path

RAW_NEW_RE = re.compile(r"\bnew\s+(?:BrowserRealtimeClient|ElkHierarchicalLayoutEngine)\s*\(")


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(Path(".").glob("packages/web/src/**/*.ts")) + list(Path(".").glob("packages/web/src/**/*.tsx"))
    )
    findings: list[str] = []
    for path in targets:
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        rel = path.as_posix()
        if "/wiring/" in rel or "/adapters/" in rel:
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if RAW_NEW_RE.search(line):
                findings.append(f"{rel}:{lineno}: construct adapters only inside wiring/ and resolve via ServiceContainer")
    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
