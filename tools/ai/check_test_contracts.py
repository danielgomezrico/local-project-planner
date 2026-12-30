#!/usr/bin/env python3
import re
import subprocess
import sys
import time
from pathlib import Path

mode = sys.argv[1] if len(sys.argv) > 1 else "--all"
findings: list[str] = []

if mode == "--mothers":
    mother = Path("packages/shared/test/mothers/workspace-mother.ts")
    if not mother.is_file():
        findings.append("packages/shared/test/mothers/workspace-mother.ts:1: missing WorkspaceMother")
    prop = Path("packages/shared/test/graph-analytics.property.test.ts")
    if not prop.is_file() or "WorkspaceMother" not in prop.read_text(encoding="utf-8"):
        findings.append("packages/shared/test/graph-analytics.property.test.ts:1: test must build fixtures via WorkspaceMother")

elif mode == "--subject":
    for p in sorted(Path(".").glob("packages/shared/test/*.test.ts")):
        if p.name in ("graph-analytics.test.ts", "snapshot-differ.test.ts", "adapter-boundaries.test.ts"):
            continue
        text = p.read_text(encoding="utf-8")
        if not re.search(r"\bfunction\s+subject\s*\(", text):
            findings.append(f"{p.as_posix()}:1: missing one-subject factory 'function subject(...)'")

elif mode == "--property":
    prop = Path("packages/shared/test/graph-analytics.property.test.ts")
    if not prop.is_file() or "fc.assert" not in prop.read_text(encoding="utf-8"):
        findings.append("packages/shared/test/graph-analytics.property.test.ts:1: pure rules must have a fast-check property test")

elif mode == "--robots":
    e2e = Path("packages/server/test/e2e/scenarios.e2e.test.ts")
    text = e2e.read_text(encoding="utf-8") if e2e.is_file() else ""
    if "VisualizerRobot" not in text:
        findings.append("packages/server/test/e2e/scenarios.e2e.test.ts:1: E2E scenarios must go through VisualizerRobot")

elif mode == "--modes":
    e2e = Path("packages/server/test/e2e/scenarios.e2e.test.ts")
    text = e2e.read_text(encoding="utf-8") if e2e.is_file() else ""
    if "E2E_MODE" not in text or "createMockDriver" not in text or "createRealDriver" not in text:
        findings.append("packages/server/test/e2e/scenarios.e2e.test.ts:1: E2E scenarios must support mock and real modes via E2E_MODE")

elif mode == "--light":
    e2e = Path("packages/server/test/e2e/scenarios.e2e.test.ts")
    text = e2e.read_text(encoding="utf-8") if e2e.is_file() else ""
    if "port: 0" not in text or "mkdtemp" not in text:
        findings.append("packages/server/test/e2e/scenarios.e2e.test.ts:1: E2E must use ephemeral port: 0 and isolated mkdtemp")

elif mode == "--unit-budget":
    budget_s = float(sys.argv[2]) if len(sys.argv) > 2 else 10.0
    start = time.monotonic()
    res = subprocess.run(["make", "test_unit"], capture_output=True, text=True, check=False)
    elapsed = time.monotonic() - start
    if res.returncode != 0:
        findings.append(f"Makefile:1: make test_unit failed (exit {res.returncode})")
    elif elapsed > budget_s:
        findings.append(f"Makefile:1: make test_unit took {elapsed:.2f}s (budget {budget_s:.1f}s)")

for f in findings:
    print(f)
raise SystemExit(1 if findings else 0)
