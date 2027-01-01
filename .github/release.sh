#!/bin/bash
# Tags and releases every version in CHANGELOG.md that has no release yet, oldest first.
# The tag goes on the last commit of main whose package.json holds that version. DRY=1 only prints.
set -euo pipefail
for v in $(grep -oP '^## \K\d+\.\d+\.\d+$' CHANGELOG.md | tac); do
  commit=''
  for c in $(git rev-list --first-parent HEAD); do
    if [ "$(git show "$c:package.json" | node -p 'JSON.parse(require("fs").readFileSync(0)).version')" = "$v" ]; then commit=$c; break; fi
  done
  if [ -z "$commit" ]; then echo "$v: no commit has this version"; exit 1; fi
  notes=$(awk -v h="## $v" '$0 == h { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md)
  if [ -n "${DRY:-}" ]; then echo "v$v -> ${commit:0:7}"; echo "$notes"; continue; fi
  if gh release view "v$v" >/dev/null 2>&1; then echo "v$v: already released"; continue; fi
  gh release create "v$v" --target "$commit" --title "$v" --notes "$notes"
done
