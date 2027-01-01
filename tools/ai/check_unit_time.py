#!/usr/bin/env python3
import json
import os
import subprocess
import tempfile
import time
from collections import Counter
from pathlib import Path

from repo_files import finish

SUITE_SECONDS = 15.0
FILE_SECONDS = 4.0
RUNS_ALONE = 2


def rows_of(only: str = "") -> list[dict]:
    with tempfile.TemporaryDirectory() as folder:
        written = Path(folder) / "times.jsonl"
        env = {**os.environ, "OWN_TIMES": str(written), "ONLY": only}
        done = subprocess.run(["make", "test_unit"], env=env, capture_output=True, text=True, check=False)
        rows = [json.loads(row) for row in written.read_text("utf-8").splitlines()] if written.exists() else []
    if done.returncode:
        finish([f"{only or 'Makefile'}:1: make test_unit is red (exit {done.returncode})"])
    if len({"file" in row for row in rows}) < 2:
        finish([f"{only or 'Makefile'}:1: make test_unit wrote no times, so nothing was measured"])
    return rows


def measure_alone(row: dict) -> None:
    for _ in range(RUNS_ALONE):
        if row["seconds"] <= FILE_SECONDS:
            return
        alone = next(other for other in rows_of(row["file"]) if other.get("file") == row["file"])
        row["seconds"] = min(row["seconds"], alone["seconds"])
    if row["seconds"] > FILE_SECONDS:
        finish([f"{row['file']}:1: make test_unit took {row['seconds']:.1f} s of its own for this file, and {FILE_SECONDS:.0f} s is the limit"])


def main() -> None:
    start = time.monotonic()
    rows = rows_of()
    clock = time.monotonic() - start
    files = sorted((row for row in rows if "file" in row), key=lambda row: -row["seconds"])
    for row in files:
        measure_alone(row)
    workers: Counter[str] = Counter()
    for row in files:
        workers[row["worker"]] += row["seconds"]
    own = max(workers.values()) + sum(row["seconds"] for row in rows if "file" not in row)
    took = f"{own:.1f} s of its own ({clock:.1f} s on the clock)"
    print(f"make test_unit: {took}, slowest file {max(row['seconds'] for row in files):.1f} s")
    finish([f"Makefile:1: make test_unit took {took}, and {SUITE_SECONDS:.0f} s is the limit"] if own > SUITE_SECONDS else [])


main()
