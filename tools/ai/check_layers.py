#!/usr/bin/env python3
import fnmatch
import json
import re
import sys
from pathlib import Path

IMPORT_RE = re.compile(r"""(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]""")


def match_layer(rel_path: str, layers: list[dict]) -> dict | None:
    for layer in layers:
        for pat in layer["files"]:
            if fnmatch.fnmatch(rel_path, pat):
                return layer
    return None


def resolve_import(src_file: Path, spec: str, all_files: set[str]) -> str | None:
    if spec == "@beads-viz/shared":
        return "packages/shared/src/index.ts"
    if not spec.startswith("."):
        return None
    base = (src_file.parent / spec).resolve()
    try:
        rel = base.relative_to(Path.cwd().resolve()).as_posix()
    except ValueError:
        return None
    candidates = [rel]
    if rel.endswith(".js"):
        stem = rel[:-3]
        candidates.extend([stem + ".ts", stem + ".tsx"])
    else:
        candidates.extend([rel + ".ts", rel + ".tsx", rel + "/index.ts", rel + "/index.tsx"])
    for cand in candidates:
        if cand in all_files:
            return cand
    return None


def main() -> int:
    layers = json.loads(Path("tools/ai/layers.json").read_text(encoding="utf-8"))
    source_files = sorted(
        p.as_posix()
        for p in list(Path(".").glob("packages/*/src/**/*.ts"))
        + list(Path(".").glob("packages/*/src/**/*.tsx"))
        + list(Path(".").glob("packages/*/test/**/*.ts"))
        + list(Path(".").glob("packages/*/test/**/*.tsx"))
    )
    all_set = set(source_files)
    seen_by_all = {l["name"] for l in layers if l.get("seen_by_all")}
    findings: list[str] = []

    adj: dict[str, list[str]] = {f: [] for f in source_files}
    file_layer: dict[str, dict] = {}

    for rel in source_files:
        layer = match_layer(rel, layers)
        if layer is None:
            findings.append(f"{rel}:1: source file belongs to no layer in tools/ai/layers.json")
            continue
        file_layer[rel] = layer

    for rel in source_files:
        layer = file_layer.get(rel)
        if not layer:
            continue
        text = Path(rel).read_text(encoding="utf-8")
        allowed = set(layer["may_use"])
        for lineno, line in enumerate(text.splitlines(), 1):
            for match in IMPORT_RE.finditer(line):
                target = resolve_import(Path(rel), match.group(1), all_set)
                if not target:
                    continue
                adj[rel].append(target)
                target_layer = file_layer.get(target)
                if not target_layer:
                    continue
                if "*" in allowed or target_layer["name"] in seen_by_all or target_layer["name"] in allowed:
                    continue
                findings.append(
                    f"{rel}:{lineno}: layer '{layer['name']}' may not import '{target_layer['name']}' ({target})"
                )

    # Cycle detection across src files
    src_only = [f for f in source_files if "/src/" in f]
    state: dict[str, int] = {}

    def dfs(node: str, stack: list[str]) -> None:
        state[node] = 1
        stack.append(node)
        for nxt in adj.get(node, []):
            if "/src/" not in nxt:
                continue
            st = state.get(nxt, 0)
            if st == 1:
                cycle = " -> ".join(stack[stack.index(nxt):] + [nxt])
                findings.append(f"{node}:1: import cycle detected: {cycle}")
            elif st == 0:
                dfs(nxt, stack)
        stack.pop()
        state[node] = 2

    for f in src_only:
        if state.get(f, 0) == 0:
            dfs(f, [])

    for finding in findings:
        print(finding)
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
