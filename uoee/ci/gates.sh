#!/usr/bin/env bash
# UOEE Gate Runner. Fail-closed: любой красный гейт => веха не закрыта.
set -euo pipefail
MS=""; ONE=""; ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; cd "$ROOT"
while [[ $# -gt 0 ]]; do case "$1" in
  --ms) MS="$2"; shift 2;; --gate) ONE="$2"; shift 2;;
  *) echo "неизвестный аргумент: $1" >&2; exit 2;; esac; done
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"; OUT="ci/run-$STAMP.json"; LOGDIR="ci/logs/$STAMP"; mkdir -p "$LOGDIR"
declare -A MATRIX=(
 [M0]="G0 G1 G2 G3 G4" [M1]="G0 G1 G2 G3 G4 G5 G6 G7"
 [M2]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10" [M3]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10"
 [M4]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10 G11" [M5]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10 G11"
 [M6]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10 G11" [M7]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G9 G10 G11"
 [M8]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G9 G10 G11 G12")
if [[ -n "$ONE" ]]; then LIST="$ONE"; else LIST="${MATRIX[${MS:-M0}]}"; fi
run(){ case "$1" in
 G0) make traceability ui-registry anti-stub i18n help-check && python3 tools/spec_conformance.py && git diff --quiet && git diff --cached --quiet;;
 G1) make bootstrap && (cd frontend && npm run build) && make migrate;;
 G2) make lint && python3 tools/thresholds_guard.py;;
 G3) make types;;
 G4) make arch;;
 G5) make test && python3 tools/coverage_gate.py;;
 G6) pytest tests/integration -k operations;;
 G7) make ui;;
 G8) make sec;;
 G9) make perf;;
 G10) make semantic;;
 G11) make mutation;;
 G12) python3 tools/dod_gate.py --require 36 && git log -1 --pretty=%H;;
 *) echo "нет такого гейта: $1" >&2; return 2;; esac; }
declare -a RESULTS=(); FAILED=0
for g in $LIST; do
  s=$(date +%s); log="$LOGDIR/$g.log"; st="GREEN"
  echo "=== $g START ==="
  if ! run "$g" >"$log" 2>&1; then st="RED"; FAILED=$((FAILED+1)); fi
  d=$(( $(date +%s) - s ))
  echo "=== $g $st (${d}s) ==="; [[ "$st" == "RED" ]] && tail -n 40 "$log"
  RESULTS+=("{\"gate\":\"$g\",\"status\":\"$st\",\"seconds\":$d,\"log\":\"$log\"}")
done
printf '{"ts":"%s","milestone":"%s","failed":%d,"gates":[%s]}\n' \
  "$STAMP" "${MS:-single}" "$FAILED" "$(IFS=,; echo "${RESULTS[*]}")" > "$OUT"
python3 -c "import json,sys;json.load(open('$OUT'))"
echo "отчёт: $OUT"
if [[ "$FAILED" -gt 0 ]]; then echo "ГЕЙТЫ КРАСНЫЕ: $FAILED. Веха НЕ закрыта."; exit 1; fi
echo "ВСЕ ГЕЙТЫ ЗЕЛЁНЫЕ"
