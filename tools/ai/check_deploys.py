#!/usr/bin/env python3
import json
import re
from pathlib import Path

from repo_files import finish, line_of, listed

HOME = "scripts/deploy/*"
LIVE = [
    r"\bgit\b[^\n|;&]*\bpush\b",
    r"['\"]push['\"]\s*,",
    r"\bgh-pages\b",
    r"\bgh\s+(?:release|workflow run|repo create|pages)\b",
    r"\bgh\s+api\b[^\n]*(?:-X|--method)\s*(?:POST|PUT|PATCH|DELETE)\b",
    r"\b(?:npm|pnpm|yarn)\s+publish\b",
    r"\b(?:wrangler|vercel|netlify|firebase)\b",
    r"uses:\s*(?:actions/deploy-pages|peaceiris/|cloudflare/)\S*",
]
CI_STEP = re.compile(r"^[ \t]*(?:- )?run:(?!\s*make [a-z_ ]+$).*$", re.M)
CONSOLES = ("Google Search Console", "Bing Webmaster Tools", "Yandex Webmaster", "Naver Search Advisor")
DATES = Path("scripts/seo/consoles.json")
PUBLIC = Path("packages/web/public")


def deploy_problems() -> list[str]:
    found = []
    for path in listed("Makefile", "package.json", "packages/*/package.json", ".githooks/*", "scripts/*", ".github/*", skip=(HOME,)):
        text = path.read_text("utf-8")
        for shape in LIVE:
            for match in re.finditer(shape, text):
                found.append(f"{path}:{line_of(text, match.start())}: [deploy] {match[0].strip()}: only scripts/deploy/ changes what is live")
    for path in listed(".github/workflows/*"):
        text = path.read_text("utf-8")
        for match in CI_STEP.finditer(text):
            found.append(f"{path}:{line_of(text, match.start())}: [deploy] {match[0].strip()}: a step of CI is one make command")
    return found


def order_problems(makefile: str) -> list[str]:
    target = re.search(r"^deploy:([^\n#]*).*\n((?:\t.*\n?)+)", makefile, re.M)
    needs, steps = (target[1].split(), target[2].strip().splitlines()) if target else ([], [])
    line = line_of(makefile, target.start()) if target else 1
    found = []
    if "check" not in needs:
        found.append(f"Makefile:{line}: [deploy] make deploy runs make check first")
    if len(steps) < 2 or not steps[-2].endswith(" release") or not steps[-1].endswith("$(MAKE) seo_ping"):
        found.append(f"Makefile:{line}: [landing] make deploy ends with the release and then make seo_ping")
    return found


def page_problems() -> list[str]:
    found = []
    keys = [path for path in listed(f"{PUBLIC}/*.txt") if re.fullmatch(r"[0-9a-f]{32}", path.stem)]
    if len(keys) != 1:
        found.append(f"{PUBLIC}:1: [landing] {len(keys)} key files of IndexNow, not one")
    found += [f"{path}:1: [landing] the file holds its own name" for path in keys if path.read_text("utf-8").strip() != path.stem]
    sitemap = PUBLIC / "sitemap.xml"
    addresses = re.findall(r"<loc>([^<]+)</loc>", sitemap.read_text("utf-8")) if sitemap.is_file() else []
    places = re.findall(r"^\s*(?:- )?url: (https://\S+)$", Path("project.yaml").read_text("utf-8"), re.M)
    found += [f"{sitemap}:1: [landing] {place} of project.yaml is missing" for place in places if place not in addresses]
    found += [f"{sitemap}:1: [landing] {address} is not ours" for address in addresses if not address.startswith(tuple(places))]
    return found


def console_problems() -> list[str]:
    states = json.loads(DATES.read_text("utf-8")) if DATES.is_file() else {}
    tickets = [json.loads(line) for line in Path(".beads/issues.jsonl").read_text("utf-8").splitlines() if line]
    still_open = {ticket["id"] for ticket in tickets if ticket.get("status") != "closed"}
    return [
        f"{DATES}:1: [landing] {name} has no date and no open ticket"
        for name in CONSOLES
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", states.get(name, "")) and states.get(name) not in still_open
    ]


def main() -> None:
    makefile = Path("Makefile").read_text("utf-8")
    finish(deploy_problems() + order_problems(makefile) + page_problems() + console_problems())


main()
