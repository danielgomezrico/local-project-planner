#!/usr/bin/env python3
import re
import sys
from pathlib import Path

ROUTER = "packages/web/src/use-address.ts"
RAW_NAVIGATION_RE = re.compile(
    r"\b(?:pushState|replaceState|popstate|hashchange|URLSearchParams)\b"
    r"|\blocation\s*\.\s*(?:search|hash|href|pathname|assign|replace)\b"
    r"|\blocation\s*=[^=]"
    r"|from\s+['\"](?:react-router(?:-dom)?|wouter|@tanstack/react-router)['\"]"
)


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(Path(".").glob("packages/web/src/**/*.ts")) + list(Path(".").glob("packages/web/src/**/*.tsx"))
    )
    findings: list[str] = []
    for path in targets:
        rel = path.as_posix()
        if not path.is_file() or path.suffix not in (".ts", ".tsx") or rel == ROUTER:
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if RAW_NAVIGATION_RE.search(line):
                findings.append(f"{rel}:{lineno}: navigate only with a Page object through useAddress in {ROUTER}")
    for finding in findings:
        print(finding)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
