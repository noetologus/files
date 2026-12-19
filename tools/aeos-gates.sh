#!/usr/bin/env bash
# One command for both gate systems: AEOS Universal (Python stack) + this stand.
#
#   bash tools/aeos-gates.sh                 # universal G0, then the stand gates
#   bash tools/aeos-gates.sh G3              # deeper universal pass + stand gates
#   bash tools/aeos-gates.sh G0 --stand-only # skip universal entirely
#   bash tools/aeos-gates.sh G4 --aeos-only  # skip the stand gates entirely
#   bash tools/aeos-gates.sh G0 --e2e        # also run the 7 browser gates
#   bash tools/aeos-gates.sh G0 --fast       # stand node+packaging gates only
#
# Why: /root/projects/universal/scripts/gates.sh knows ruff/xenon/pytest but not
# a single thing about node --check, the stand's own checkers, artifact freshness
# or Playwright for HTML pages; tools/gates.sh knows the opposite. Neither alone
# is a release gate for this repo. The two results are reported per system and
# combined into one exit code — a universal failure is never hidden by a stand
# pass, or the other way round.
set -uo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=gate-lib.sh
source "$(dirname "$0")/gate-lib.sh"
START_TS=$(date +%s)

UNIVERSAL="${UNIVERSAL:-/root/projects/universal}"
AEOS_GATES="$UNIVERSAL/scripts/gates.sh"
MAX_GATE="G0"
AEOS_ONLY=0
STAND_ONLY=0
WANT_E2E=0
STRICT="${STRICT:-0}"
FAILED=()
E2E_RUN=0
E2E_SKIP=0
E2E_FAIL=0
AEOS_RC="skipped"

while [[ $# -gt 0 ]]; do
  case "$1" in
    G0|G1|G2|G3|G4) MAX_GATE="$1" ;;
    --aeos-only) AEOS_ONLY=1 ;;
    --stand-only) STAND_ONLY=1 ;;
    --e2e) WANT_E2E=1 ;;
    --fast) WANT_E2E=0 ;;
    -h|--help) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) printf 'unknown argument: %s (see --help)\n' "$1" >&2; exit 2 ;;
  esac
  shift
done

banner "AEOS universal gates ($MAX_GATE)"
if [[ $STAND_ONLY -eq 1 ]]; then
  echo "[SKIP] universal gates — --stand-only given"
elif [[ ! -x "$AEOS_GATES" ]]; then
  printf '[SKIP] universal gates — %s not found (set $UNIVERSAL)\n' "$AEOS_GATES"
else
  # Streamed, not swallowed: the caller needs the per-subgate [PASS]/[FAIL] lines.
  "$AEOS_GATES" "$PWD" "$MAX_GATE"; AEOS_RC=$?
  if [[ $AEOS_RC -eq 0 ]]; then
    echo "[OK] universal gates $MAX_GATE passed"
  else
    mark_failed "universal $MAX_GATE (rc=$AEOS_RC)"
    echo "[NOTE] universal failures above are the shared Python gates (ruff/xenon/bandit/…);"
    echo "       the stand gates below still run, so you see both verdicts in one pass."
  fi
fi

if [[ $AEOS_ONLY -eq 0 ]]; then
  banner "stand node gates"
  node_gate "lint"        lint.js
  node_gate "smoke"       smoke.js
  node_gate "sim"         sim-check.js
  node_gate "universal"   universal-check.js
  node_gate "modular"     modular-check.js
  node_gate "ingest"      ingest-check.js
  node_gate "data"        data-check.js
  node_gate "synthesis"   synthesis-check.js
  node_gate "nexus"       nexus-check.js
  node_gate "atlas-synth" atlas-synth-check.js
node_gate "latex" latex-check.js
node_gate "graph" graph-check.js

  banner "packaging gates"
  PY="$(command -v python3 || true)"
  py_gate "standalone fresh (index)"     tools/build-standalone.py --check
  py_gate "standalone fresh (synthesis)" tools/build-synthesis-standalone.py --check
  py_gate "standalone fresh (nexus)"     tools/build-nexus-standalone.py --check
  py_gate "package manifest + coverage"  tools/package.py --check
  note_gate "embed bundle freshness (owned elsewhere)" tools/build-embed.py --check

  banner "browser gates"
  if [[ $WANT_E2E -ne 1 ]]; then
    echo "[SKIP] browser gates — not requested (add --e2e, or use tools/gates.sh)"
    [[ "$STRICT" == "1" ]] && mark_failed "browser gates not run under STRICT"
  else
    E2E_PY="$(pick_python || true)"
    if ready_line="$(playwright_ready "$E2E_PY")"; then
      echo "$ready_line"
      for gate in e2e ingest-e2e ui-audit ui-theme-audit data-e2e synthesis-e2e nexus-e2e; do
        script="tools/$gate.py"
        if [[ ! -f "$script" ]]; then
          printf '[SKIP] %s — %s does not exist yet\n' "$gate" "$script"
          E2E_SKIP=$((E2E_SKIP + 1)); continue
        fi
        out=$("$E2E_PY" "$script" 2>&1); rc=$?
        skip_line=$(printf '%s\n' "$out" | grep -m1 '^SKIP' || true)
        if [[ -n "$skip_line" ]]; then
          printf '[SKIP] %s — %s\n' "$gate" "${skip_line#SKIP }"
          E2E_SKIP=$((E2E_SKIP + 1))
          [[ "$STRICT" == "1" ]] && mark_failed "$gate skipped under STRICT"
        elif [[ $rc -ne 0 ]]; then
          printf '[FAIL] %s (%s, rc=%s)\n' "$gate" "$script" "$rc"
          printf '%s\n' "$out" | tail -8 | sed 's/^/       /'
          E2E_FAIL=$((E2E_FAIL + 1)); mark_failed "$gate"
        else
          printf '[PASS] %s · %s\n' "$gate" "$(printf '%s' "$out" | tail -1)"
          E2E_RUN=$((E2E_RUN + 1))
        fi
      done
    else
      printf '[SKIP] browser gates — %s\n' "$ready_line"
      E2E_SKIP=7
      [[ "$STRICT" == "1" ]] && mark_failed "browser gates skipped under STRICT"
    fi
  fi
fi

banner "summary"
printf 'universal: %s (max_gate=%s)\n' "$AEOS_RC" "$MAX_GATE"
printf 'e2e: run %s, skipped %s, failed %s\n' "$E2E_RUN" "$E2E_SKIP" "$E2E_FAIL"
ELAPSED=$(( $(date +%s) - START_TS ))
printf 'total: %ss\n' "$ELAPSED"
if [[ ${#FAILED[@]} -gt 0 ]]; then
  printf 'failed: %s\n' "${FAILED[*]}"
  echo "*** AEOS+STAND GATES FAILED"
  exit 1
fi
echo "ALL GATES PASSED"
echo "*** PASSED"
