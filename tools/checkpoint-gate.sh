#!/usr/bin/env bash
# checkpoint-gate: an epic is not finished until the work is committed and pushed.
# A sandbox that dies mid-epic must cost the last step, not the whole branch.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0

# Gate evidence is written by the very run that checks the tree: treating it as
# dirt would make a checkpoint impossible after any gate run. It is committed
# with the release, and the paths are named so nothing else is excused.
dirty="$(git status --porcelain | grep -vE ' (artifacts/|ui-audit-v9/)' || true)"
if [ -n "$dirty" ]; then
  printf '[FAIL] worktree is dirty (%s path(s))\n' "$(printf '%s\n' "$dirty" | wc -l | tr -d ' ')"
  printf '%s\n' "$dirty" | head -8
  fail=1
else
  printf '[PASS] worktree clean\n'
fi

branch="$(git rev-parse --abbrev-ref HEAD)"
if ! upstream="$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null)"; then
  printf '[FAIL] %s has no upstream branch\n' "$branch"
  fail=1
else
  ahead="$(git rev-list --count "$upstream..HEAD" 2>/dev/null || echo 0)"
  if [ "$ahead" != "0" ]; then
    printf '[FAIL] %s commit(s) not pushed to %s\n' "$ahead" "$upstream"
    fail=1
  else
    printf '[PASS] %s is pushed to %s\n' "$branch" "$upstream"
  fi
fi

if [ "$fail" -eq 0 ]; then
  echo "CHECKPOINT PASSED · $(git rev-parse --short HEAD) on $branch"
  exit 0
fi
echo "CHECKPOINT FAILED"
exit 1
