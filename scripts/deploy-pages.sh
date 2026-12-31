#!/usr/bin/env bash
set -euo pipefail

REPO="danielgomezrico/beads-visualizer"
BRANCH="gh-pages"
URL="https://danielgomezrico.github.io/beads-visualizer/"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fail() {
  echo "deploy: $1" >&2
  exit 1
}

git_gh() {
  git -c credential.helper= -c credential.helper='!gh auth git-credential' -c core.hooksPath=/dev/null "$@"
}

[ -z "$(git -C "$ROOT" status --porcelain)" ] || fail "commit your changes first"
gh auth status >/dev/null 2>&1 || fail "sign in first: gh auth login"
VERSION="$(git -C "$ROOT" rev-parse --short HEAD)"

echo "Building $VERSION"
pnpm --dir "$ROOT" --filter @beads-viz/shared build >/dev/null
pnpm --dir "$ROOT/packages/web" exec vite build --mode pages --base=/beads-visualizer/ --outDir "$WORK/build" --emptyOutDir --logLevel warn
touch "$WORK/build/.nojekyll"
grep -q "Content-Security-Policy" "$WORK/build/index.html" || fail "the build has no content policy"
if grep -rlE "/Users/|\.beads/issues" "$WORK/build"; then
  fail "the files above hold data of this computer"
fi

if ! gh repo view "$REPO" >/dev/null 2>&1; then
  echo "Creating the public repository $REPO"
  gh repo create "$REPO" --public --homepage "$URL" --description "Outline, board and dependencies of your local Beads projects" >/dev/null
fi

git init -q -b "$BRANCH" "$WORK/site"
cd "$WORK/site"
git remote add origin "https://github.com/$REPO.git"
if git_gh ls-remote --exit-code origin "$BRANCH" >/dev/null 2>&1; then
  git_gh fetch -q --depth 1 origin "$BRANCH"
  git reset -q --hard FETCH_HEAD
  [ -f .nojekyll ] || fail "$BRANCH of $REPO holds something that this script did not write"
  git rm -rq .
fi
cp -R "$WORK/build/." .
git add -A
if git diff --cached --quiet; then
  echo "Nothing changed in the page"
else
  git config user.name "$(gh api user -q .login)"
  git config user.email "$(gh api user -q '"\(.id)+\(.login)@users.noreply.github.com"')"
  git -c commit.gpgsign=false commit -q -m "build(page): publish $VERSION"
  git_gh push -q origin "$BRANCH"
fi

if ! gh api "repos/$REPO/pages" >/dev/null 2>&1; then
  gh api -X POST "repos/$REPO/pages" -f "source[branch]=$BRANCH" -f "source[path]=/" >/dev/null
fi

SCRIPT="$(grep -oE 'assets/index-[^"]+\.js' index.html | head -1)"
echo "Waiting until GitHub serves the new page"
for _ in $(seq 1 60); do
  if curl -fsS -H 'Cache-Control: no-cache' "$URL?v=$VERSION" 2>/dev/null | grep -qF "$SCRIPT"; then
    echo "Live: $URL"
    exit 0
  fi
  sleep 5
done
fail "pushed, but $URL does not show the new page yet"
