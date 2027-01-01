#!/usr/bin/env python3
import json
import os
import re
import subprocess
from pathlib import Path

from repo_files import finish, line_of, listed

EXACT = re.compile(r"\d+\.\d+\.\d+(?:-[\w.]+)?")
MOVING_COMMANDS = [
    (r"\b(?:npx|bunx|uvx|pipx|pnpm dlx|pnpx|pip3? install)\b", "takes a package that no lock file has"),
    (r"@latest\b", "latest moves"),
    (r"--no-frozen-lockfile\b", "may rewrite the lock file"),
    (r"\bpnpm (?:install|i)\b(?![^\n]*(?:--frozen-lockfile| first: ))", "needs --frozen-lockfile"),
    (r"\bcurl\b[^\n]*\|\s*(?:ba|z)?sh\b", "runs what a server sends today"),
    (r"\bgh pr merge\b", "merges with nobody asking"),
]
MOVING_WORKFLOW = [
    (r"^\s*-?\s*uses:(?!\s*(?:\./|\S+@[0-9a-f]{40}\b)).*$", "pin the action to its commit, with its tag in a comment"),
    (r"^\s*runs-on:.*-latest\b", "name the version of the machine"),
    (r"^\s*(?:image|container):(?!.*@sha256:).*$", "pin the image to its digest"),
    (r"^\s*version:(?!\s*['\"]?\d+\.\d+\.\d+['\"]?\s*$).*$", "write the exact version"),
]
MACHINE_MAKEFILE = [
    (r"^(?:\t[@-]*(?:exec )?(?:\w+=\S+ )*|[A-Z]+ [:?]?= )(?:node|python3?)\b", "use $(NODE) or $(PYTHON), the ones of the project"),
]
MACHINE_WORKFLOW = [(r"^\s*(?:node|python)-version:.*$", "the version is in .nvmrc or .python-version")]
SECOND_FILES = ("*.node-version", "*.tool-versions", "*mise.toml", "packages/*.nvmrc", "packages/*.python-version")


def search(kind: str, shapes: list[tuple[str, str]], files: list[Path]) -> list[str]:
    found = []
    for path in files:
        text = path.read_text("utf-8")
        for shape, message in shapes:
            for match in re.finditer(shape, text, re.M):
                start = match.start() + len(match[0]) - len(match[0].lstrip())
                found.append(f"{path}:{line_of(text, start)}: [{kind}] {match[0].strip()}: {message}")
    return found


def manifest_problems(path: Path) -> list[str]:
    text = path.read_text("utf-8")
    manifest = json.loads(text)
    named = {**manifest.get("dependencies", {}), **manifest.get("devDependencies", {})}
    if path.parent == Path("."):
        named["packageManager"] = manifest.get("packageManager", "nothing").removeprefix("pnpm@").split("+")[0]
    moving = [
        f"{path}:{line_of(text, max(text.find(json.dumps(name)), 0))}: [moving] {name} is {version}, not one version"
        for name, version in named.items()
        if not EXACT.fullmatch(version) and version != "workspace:*"
    ]
    second = [
        f"{path}:1: [machine] {key}: the version is in .nvmrc and packageManager"
        for key in ("engines", "devEngines", "volta")
        if key in manifest
    ]
    return moving + second


def version_of(command: str) -> str:
    try:
        shown = subprocess.run([command, "--version"], capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return "nothing"
    return re.sub(r"^\D+", "", shown.strip())


def text_of(path: str) -> str:
    return Path(path).read_text("utf-8").strip() if Path(path).is_file() else "nothing"


def toolchain_problems() -> list[str]:
    node, python = text_of(".nvmrc"), text_of(".python-version")
    manager = json.loads(text_of("package.json")).get("packageManager", "")
    nvm = os.environ.get("NVM_DIR") or str(Path.home() / ".nvm")
    found = [
        f"{file}:1: [moving] {version} is not one version"
        for file, version in ((".nvmrc", node), (".python-version", python))
        if not EXACT.fullmatch(version)
    ]
    for file, wanted, command in (
        (".nvmrc", node, f"{nvm}/versions/node/v{node}/bin/node"),
        (".python-version", python, ".venv/bin/python3"),
        ("package.json", manager.removeprefix("pnpm@").split("+")[0], "pnpm"),
    ):
        here = version_of(command)
        if here != wanted:
            found.append(f"{file}:1: [machine] {command} is {here}, not {wanted}. Run make setup")
    return found


def main() -> None:
    workflows = listed(".github/workflows/*")
    manifests = listed("package.json", "packages/*/package.json")
    found = [problem for path in manifests for problem in manifest_problems(path)]
    if not re.search(r"^verifyDepsBeforeRun: error$", text_of("pnpm-workspace.yaml"), re.M):
        found.append("pnpm-workspace.yaml:1: [moving] write verifyDepsBeforeRun: error, or pnpm installs by itself")
    if not listed("pnpm-lock.yaml"):
        found.append("pnpm-lock.yaml:1: [moving] the lock file goes in git")
    scripts = listed("Makefile", ".githooks/*", "scripts/*", ".github/*", skip=("scripts/deps/*",))
    bots = listed("*renovate.json*", ".github/dependabot.yml")
    found += search("moving", MOVING_COMMANDS, scripts)
    found += search("moving", MOVING_WORKFLOW, workflows)
    found += search("moving", [(r"automerge[\"']?\s*:\s*true", "nobody asked for this merge")], bots)
    found += search("machine", MACHINE_MAKEFILE, listed("Makefile"))
    found += search("machine", MACHINE_WORKFLOW, workflows)
    found += [f"{path}:1: [machine] a second place for a version" for path in listed(*SECOND_FILES)]
    finish(found + toolchain_problems())


main()
