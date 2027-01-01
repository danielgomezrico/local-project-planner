import subprocess
import sys
from fnmatch import fnmatch
from pathlib import Path


def listed(*globs: str, skip: tuple[str, ...] = ()) -> list[Path]:
    shown = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], capture_output=True, text=True, check=True
    )
    names = sorted(set(filter(None, shown.stdout.split("\0"))))
    return [
        Path(name)
        for name in names
        if any(fnmatch(name, glob) for glob in globs)
        and not any(fnmatch(name, glob) for glob in skip)
        and Path(name).is_file()
    ]


def line_of(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def finish(findings: list[str]) -> None:
    print("\n".join(findings) or "Nothing found.")
    sys.exit(1 if findings else 0)
