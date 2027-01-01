#!/usr/bin/env python3
import subprocess
import time

from repo_files import finish

SECONDS = 15.0


def main() -> None:
    start = time.monotonic()
    done = subprocess.run(["make", "test_unit"], capture_output=True, text=True, check=False)
    took = time.monotonic() - start
    if done.returncode:
        finish([f"Makefile:1: make test_unit is red (exit {done.returncode})"])
    finish([f"Makefile:1: make test_unit took {took:.1f} s, and {SECONDS:.0f} s is the limit"] if took > SECONDS else [])


main()
