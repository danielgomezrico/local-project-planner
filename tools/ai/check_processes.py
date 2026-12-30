#!/usr/bin/env python3
import sys
from pathlib import Path

mode = sys.argv[1] if len(sys.argv) > 1 else "--all"
findings: list[str] = []

makefile = Path("Makefile").read_text(encoding="utf-8") if Path("Makefile").is_file() else ""
ci = Path(".github/workflows/ci.yml").read_text(encoding="utf-8") if Path(".github/workflows/ci.yml").is_file() else ""
hook = Path(".githooks/pre-push").read_text(encoding="utf-8") if Path(".githooks/pre-push").is_file() else ""

if mode in ("--all", "--processes"):
    for target in ("setup:", "build:", "run:", "install:", "test:", "clean:"):
        if target not in makefile:
            findings.append(f"Makefile:1: missing required automated process target '{target[:-1]}'")

if mode in ("--all", "--fast-feedback"):
    if "check_quick:" not in makefile:
        findings.append("Makefile:1: missing check_quick target")
    if "make check" not in ci:
        findings.append(".github/workflows/ci.yml:1: CI must run 'make check'")
    if "make check" not in hook:
        findings.append(".githooks/pre-push:1: pre-push hook must run 'make check'")

for f in findings:
    print(f)
raise SystemExit(1 if findings else 0)
