#!/usr/bin/env python3
import re
import sys
from pathlib import Path

from repo_files import finish, line_of, listed

PROCESSES = ("setup", "build", "run", "install", "uninstall", "test", "clean", "deploy", "deps_update")
STEPS = re.compile(
    r"^\s*(?:\$ )?(?:[A-Z_]+=\S+ )*(?:pnpm|npm|npx|yarn|vitest|vite|tsc|biome|bash scripts/|sh scripts/|node (?:scripts|packages|tools)/|python3? tools/|gh |launchctl|git push)\b.*$",
    re.M,
)
QUESTIONS = re.compile(r"^\s*(?:read\s+(?:-\w+\s+)*-p\b|read\s+-rp\b|select\s+\w+\s+in\b).*$|\breadline\.createInterface\b.*$", re.M)
BLOCK = re.compile(r"^```(?:bash|sh|shell|console)?\n(.*?)^```", re.M | re.S)


def process_problems(makefile: str) -> list[str]:
    found = [f"Makefile:1: make {name} is missing" for name in PROCESSES if not re.search(rf"^{name}:", makefile, re.M)]
    for path in listed("*.md", skip=("docs/ai/*", "tools/ai/*", ".claude/skills/*")):
        text = path.read_text("utf-8")
        for block in BLOCK.finditer(text):
            for step in STEPS.finditer(block[1]):
                found.append(f"{path}:{line_of(text, block.start(1) + step.start())}: {step[0].strip()}: a document names the make command")
    for path in listed("scripts/*", ".githooks/*", "Makefile"):
        text = path.read_text("utf-8")
        for question in QUESTIONS.finditer(text):
            found.append(f"{path}:{line_of(text, question.start())}: {question[0].strip()}: a process never asks")
    return found


def feedback_problems(makefile: str) -> list[str]:
    hooks = {".githooks/pre-commit": "make check_quick", ".githooks/pre-push": "make check", ".githooks/commit-msg": "make lint_commit"}
    found = [] if re.search(r"^check_quick:", makefile, re.M) else ["Makefile:1: make check_quick is missing"]
    for name, command in {**hooks, ".github/workflows/ci.yml": "make check", ".claude/settings.json": "quick_hook.py"}.items():
        path = Path(name)
        text = path.read_text("utf-8") if path.is_file() else ""
        if not re.search(rf"{re.escape(command)}(?![\w-])", text):
            found.append(f"{name}:1: it must run {command}")
    return found


def main() -> None:
    makefile = Path("Makefile").read_text("utf-8")
    finish(feedback_problems(makefile) if "--fast-feedback" in sys.argv else process_problems(makefile))


main()
