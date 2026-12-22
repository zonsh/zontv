#!/bin/sh
# Builds the app and puts it live in the folder the released server serves
# (`vite preview --outDir <folder>`), with no moment where it is missing: the new
# files go in beside the old ones, and the page that points at them comes last.
# Files from earlier builds stay two weeks after they were last live, so a tab opened
# before still finds the parts it loads later (the player).
#
#   release.sh                    release the checked-out commit (refused with changes not in one)
#   ZONTV_RELEASE_DIRTY=1 release.sh   release the working tree anyway, stamped "<commit>-dirty"
#   release.sh --rollback [commit]     put an earlier release's page back (the one before, by default)
#
# Each release's page is kept in $LIVE.releases/<commit>.html, beside the live folder
# (not served), for a rollback, and the order they went live in $LIVE.releases/history, so
# rolling back again steps further back rather than to the release just left.
set -eu
cd "$(dirname "$0")/.."

LIVE="${ZONTV_LIVE_DIR:-$HOME/.local/share/zontv/web}"
RELEASES="$LIVE.releases"
# The releases in the order they went live, one commit a line, the live one last. A rollback
# takes the live one off the end, so a second rollback goes further back. The pages' own times
# can't say the order: they are refreshed whenever a release stops being live (its two weeks).
HISTORY="$RELEASES/history"
mkdir -p "$LIVE" "$RELEASES"

# The commit a live page was built from, from its <meta name="zontv-commit">.
commit_of() {
  sed -n 's/.*<meta name="zontv-commit" content="\([^"]*\)".*/\1/p' "$1" | head -n 1
}

# A history from before one was kept: the kept pages by their times, oldest first (the best
# guess there is), then the live one ($1) last.
seed_history() {
  [ -f "$HISTORY" ] && return 0
  ls -tr "$RELEASES" | sed -n 's/\.html$//p' | grep -vx "$1" > "$HISTORY" || true
  if [ -f "$RELEASES/$1.html" ]; then echo "$1" >> "$HISTORY"; fi
}

# Replace the live page in one step (a reader never sees half of it).
put_live() {
  cp "$1" "$LIVE/.index.html" && mv "$LIVE/.index.html" "$LIVE/index.html"
}

# Fresh times on every file a release's page loads, now or later: the files its page names,
# then the ones those name in turn (the player and the other pages load on demand, and only
# the code names them), with their compressed copies. Its two weeks start again from here.
touch_release() {
  [ -d "$LIVE/assets" ] || return 0
  names="$(mktemp)"
  reached="$(mktemp)"
  ls "$LIVE/assets" > "$names"
  grep -o '/assets/[^"]*' "$1" | sed 's#^/assets/##' | sort -u > "$reached"
  while :; do
    before="$(wc -l < "$reached")"
    (cd "$LIVE/assets" && xargs grep -IohF -f "$names" < "$reached" 2>/dev/null || true) | cat - "$reached" | sort -u > "$reached.new"
    mv "$reached.new" "$reached"
    if [ "$(wc -l < "$reached")" = "$before" ]; then break; fi
  done
  while read -r asset; do
    for file in "$LIVE/assets/$asset" "$LIVE/assets/$asset.br" "$LIVE/assets/$asset.gz"; do
      if [ -f "$file" ]; then touch "$file"; fi
    done
  done < "$reached"
  rm -f "$names" "$reached"
}

if [ "${1:-}" = "--rollback" ]; then
  current="$(commit_of "$LIVE/index.html" 2>/dev/null || true)"
  target=""
  back=""
  if [ -n "${2:-}" ]; then
    target="$2"
  else
    # The release live before this one: back along the history, past the live one (twice in a
    # row where it was released twice) and any whose kept page has aged out.
    seed_history "${current:-none}"
    back="$(mktemp)"
    cp "$HISTORY" "$back"
    while [ -s "$back" ]; do
      last="$(tail -n 1 "$back")"
      if [ "$last" != "${current:-none}" ] && [ -f "$RELEASES/$last.html" ]; then
        target="$last"
        break
      fi
      sed '$d' "$back" > "$back.new" && mv "$back.new" "$back"
    done
  fi
  [ -n "$target" ] && [ -f "$RELEASES/$target.html" ] || {
    [ -n "$back" ] && rm -f "$back"
    echo "No kept release ${target:-before $current} in $RELEASES. Kept: $(ls "$RELEASES" | sed -n 's/\.html$//p' | tr '\n' ' ')" >&2
    exit 1
  }
  put_live "$RELEASES/$target.html"
  # The history ends at what is live now: stepped back, it loses what was rolled away from;
  # a release named on purpose goes on the end, so the next bare rollback leaves it again.
  if [ -n "$back" ]; then
    mv "$back" "$HISTORY"
  else
    echo "$target" >> "$HISTORY"
  fi
  # Its files age out two weeks after they were last live; this keeps them two more.
  touch_release "$LIVE/index.html"
  echo "Rolled back to $target (was ${current:-unknown}). Parts it loads later must still be in $LIVE/assets (kept two weeks)."
  exit 0
fi

# Only what is in a commit goes live, so the live build can be told apart and made again.
COMMIT="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ]; then
  if [ "${ZONTV_RELEASE_DIRTY:-}" != 1 ]; then
    echo "The working tree has changes not in a commit:" >&2
    git status --short >&2
    echo "Commit them first, or release them anyway with ZONTV_RELEASE_DIRTY=1." >&2
    exit 1
  fi
  COMMIT="$COMMIT-dirty"
fi

NEXT="$(mktemp -d "$LIVE.next.XXXXXX")"
trap 'rm -rf "$NEXT"' EXIT

pnpm exec tsc -b
pnpm test
# The shared logic, which the phone and tablet app uses too.
pnpm --dir ../../packages/core exec tsc --noEmit
pnpm --dir ../../packages/core exec vitest run
ZONTV_COMMIT="$COMMIT" pnpm exec vite build --outDir "$NEXT" --emptyOutDir

# The page going live is kept for a rollback; so is the live one, if it was made before
# releases were kept.
previous="$(commit_of "$LIVE/index.html" 2>/dev/null || true)"
[ -f "$LIVE/index.html" ] && [ ! -f "$RELEASES/${previous:-previous}.html" ] && cp "$LIVE/index.html" "$RELEASES/${previous:-previous}.html"
# The outgoing release's two weeks start now, when it stops being live, not when it was made:
# after a quiet fortnight its parts would go in this very run, under every tab still open on it,
# and its kept page with them, just when a rollback to it may be wanted.
if [ -f "$LIVE/index.html" ]; then
  touch_release "$LIVE/index.html"
  touch "$RELEASES/${previous:-previous}.html"
fi
seed_history "${previous:-previous}"
cp "$NEXT/index.html" "$RELEASES/$COMMIT.html"

# Fresh times on everything this build made, so only what no build has made lately ages out.
find "$NEXT" -type f -exec touch {} +
rsync -a --exclude index.html "$NEXT"/ "$LIVE"/
put_live "$NEXT/index.html"
# In the history after the one it replaced, which goes in first where the history doesn't end
# with it (a history edited by hand, say).
if [ -f "$RELEASES/${previous:-previous}.html" ] && [ "$(tail -n 1 "$HISTORY")" != "${previous:-previous}" ]; then
  echo "${previous:-previous}" >> "$HISTORY"
fi
echo "$COMMIT" >> "$HISTORY"
find "$LIVE/assets" -type f -mtime +14 -delete
# Kept pages whose files have aged out can't be rolled back to, nor stepped back through.
find "$RELEASES" -name '*.html' -mtime +14 -delete
while read -r kept; do
  if [ -f "$RELEASES/$kept.html" ]; then echo "$kept"; fi
done < "$HISTORY" > "$HISTORY.new"
mv "$HISTORY.new" "$HISTORY"

echo "Released $COMMIT to $LIVE (before: ${previous:-none}; roll back with: pnpm --filter web release --rollback)"
