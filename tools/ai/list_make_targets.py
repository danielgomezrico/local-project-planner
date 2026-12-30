#!/usr/bin/env python3
import re
from pathlib import Path

text = Path("Makefile").read_text(encoding="utf-8")
for match in re.finditer(r"^([a-zA-Z0-9][a-zA-Z0-9_-]*)\s*:", text, re.MULTILINE):
    name = match.group(1)
    if name not in {".PHONY"}:
        print(name)
