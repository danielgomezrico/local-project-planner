#!/usr/bin/env python3
import json
import os
import subprocess
import tempfile
import time
from collections import Counter
from pathlib import Path

from repo_files import finish

SECONDS = 15.0


def own_seconds(times: Path) -> float | None:
    workers: Counter[str] = Counter()
    for row in map(json.loads, times.read_text("utf-8").splitlines() if times.exists() else []):
        workers[row["worker"]] += row["ms"] / 1000
    main = workers.pop("main", None)
    return main + max(workers.values()) if main and workers else None


def main() -> None:
    with tempfile.TemporaryDirectory() as folder:
        times = Path(folder) / "times.jsonl"
        start = time.monotonic()
        done = subprocess.run(
            ["make", "test_unit"], env={**os.environ, "OWN_TIMES": str(times)}, capture_output=True, text=True, check=False
        )
        clock = time.monotonic() - start
        own = own_seconds(times)
    if done.returncode:
        finish([f"Makefile:1: make test_unit is red (exit {done.returncode})"])
    if own is None:
        finish(["Makefile:1: make test_unit wrote no times, so nothing was measured"])
    took = f"{own:.1f} s of its own ({clock:.1f} s on the clock)"
    print(f"make test_unit: {took}")
    finish([f"Makefile:1: make test_unit took {took}, and {SECONDS:.0f} s is the limit"] if own > SECONDS else [])


main()
