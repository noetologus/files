#!/usr/bin/env bash
# v31 §0.3: an epic is finished only when its work is committed and pushed.
# The sandbox was reset twice during v30.4; anything that lived only in the
# container was lost. This gate refuses to call an epic done on a dirty or
# unpushed tree.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0
dirty="$(git status --porcelain)"
if [[ -n "$dirty" ]]; then
  echo "[FAIL] working tree is dirty:"
  printf '%s\n' "$dirty" | head -20
  fail=1
else
  echo "[PASS] working tree is clean"
fi

branch="$(git rev-parse --abbrev-ref HEAD)"
if git rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
  ahead="$(git rev-list --count '@{u}..HEAD')"
  if [[ "$ahead" != "0" ]]; then
    echo "[FAIL] $ahead commit(s) on $branch are not pushed"
    fail=1
  else
    echo "[PASS] $branch is pushed ($(git rev-parse --short HEAD))"
  fi
else
  echo "[FAIL] $branch has no upstream; push with git push -u origin $branch"
  fail=1
fi

if [[ "$fail" == "0" ]]; then
  echo "CHECKPOINT PASSED · $(git rev-parse --short HEAD) on $branch"
else
  echo "CHECKPOINT FAILED · commit and push before calling the epic done"
fi
exit "$fail"
