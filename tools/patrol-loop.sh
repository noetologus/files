#!/bin/sh
# Hourly patrol of child-session branches. crontab is not available in this sandbox, so the
# loop is the mechanism; it writes WATCH.md and a dated log so a finished child is noticed
# even when nobody asks. exit code of watch-children.py (1 = a branch is ready to merge) is
# recorded, never acted on: merging is a decision, not a poll.
cd "$(dirname "$0")/.." || exit 1
while :; do
  { echo "## patrol $(date -u +%Y-%m-%dT%H:%M:%SZ)"; timeout 300 python3 tools/watch-children.py 2>&1; echo; } >> work/PATROL.log 2>&1
  # published site: liveness + TLS window + byte-identity of the served release
  { timeout 300 python3 tools/watch-site.py 2>&1; } >> work/PATROL.log 2>&1
  # keep the log bounded: an unbounded append is a disk leak, a truncating one hides history
  if [ "$(wc -c < work/PATROL.log)" -gt 200000 ]; then tail -n 400 work/PATROL.log > work/PATROL.log.tmp && mv work/PATROL.log.tmp work/PATROL.log; fi
  sleep 3600
done
