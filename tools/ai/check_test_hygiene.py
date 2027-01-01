#!/usr/bin/env python3
import re
import sys
from pathlib import Path

from repo_files import listed

SKIP_ONLY_RE = re.compile(r"\b(?:it|test|describe)\.(?:skip|only|todo|fails|skipIf|runIf)\b|\b(?:xit|xdescribe|fit|fdescribe)\s*\(")
SLEEP_RE = re.compile(r"\bsetTimeout\s*\(|\bsleep\s*\(")


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].startswith("--") else "--all"
    file_args = [Path(p) for p in sys.argv[2:]] if mode.startswith("--") and len(sys.argv) > 2 else (
        [Path(p) for p in sys.argv[1:]] if not mode.startswith("--") else []
    )
    targets = file_args if file_args else listed("packages/*/test/*.ts", "packages/*/test/*.tsx", "scripts/*.test.mjs")
    findings: list[str] = []
    for path in targets:
        if not path.is_file() or path.suffix not in (".ts", ".tsx", ".mjs"):
            continue
        rel = path.as_posix()
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if mode in ("--all", "--skip-only") and SKIP_ONLY_RE.search(line):
                findings.append(f"{rel}:{lineno}: skipped or focused test forbidden")
            if mode in ("--all", "--no-sleeps") and SLEEP_RE.search(line):
                findings.append(f"{rel}:{lineno}: fixed wait / sleep forbidden in tests")
    for f in findings:
        print(f)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
