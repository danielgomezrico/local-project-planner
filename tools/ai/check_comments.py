#!/usr/bin/env python3
import sys
from pathlib import Path

ROOT = Path(".")


def scan_file(path: Path) -> list[str]:
    findings: list[str] = []
    text = path.read_text(encoding="utf-8")
    i = 0
    n = len(text)
    line = 1
    in_str: str | None = None
    in_template = False

    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""

        if ch == "\n":
            line += 1
            i += 1
            continue

        if in_str:
            if ch == "\\":
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue

        if in_template:
            if ch == "\\":
                i += 2
                continue
            if ch == "`":
                in_template = False
            i += 1
            continue

        if ch in ("'", '"'):
            in_str = ch
            i += 1
            continue
        if ch == "`":
            in_template = True
            i += 1
            continue

        if line == 1 and ch == "#" and nxt == "!":
            while i < n and text[i] != "\n":
                i += 1
            continue

        if ch == "/" and nxt == "/":
            start_line = line
            end = text.find("\n", i)
            if end == -1:
                end = n
            snippet = text[i:end].strip()
            findings.append(f"{path}:{start_line}: comment not allowed ({snippet[:60]})")
            i = end
            continue

        if ch == "/" and nxt == "*":
            start_line = line
            end = text.find("*/", i + 2)
            if end == -1:
                end = n
            else:
                end += 2
            block = text[i:end]
            findings.append(f"{path}:{start_line}: block comment not allowed")
            line += block.count("\n")
            i = end
            continue

        i += 1

    return findings


def main() -> int:
    targets = [Path(p) for p in sys.argv[1:]] if len(sys.argv) > 1 else sorted(
        list(ROOT.glob("packages/*/src/**/*.ts")) + list(ROOT.glob("packages/*/src/**/*.tsx"))
    )
    all_findings: list[str] = []
    for p in targets:
        if not p.is_file() or p.suffix not in (".ts", ".tsx"):
            continue
        all_findings.extend(scan_file(p))
    for f in all_findings:
        print(f)
    return 1 if all_findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
