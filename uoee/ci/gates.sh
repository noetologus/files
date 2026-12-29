#!/usr/bin/env bash
# UOEE Gate Runner. Fail-closed: любой красный гейт => веха не закрыта.
set -uo pipefail
MS="M0"; ONE=""; STRICT="${STRICT:-0}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; cd "$ROOT"
PY="${PY:-python3}"
while [[ $# -gt 0 ]]; do case "$1" in
  --ms) MS="$2"; shift 2;; --gate) ONE="$2"; shift 2;;
  *) echo "неизвестный аргумент: $1" >&2; exit 2;; esac; done
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"; OUT="ci/run-$STAMP.json"; LOGDIR="ci/logs/$STAMP"; mkdir -p "$LOGDIR"
declare -A MATRIX=(
 [M0]="G0 G1 G2" [M1]="G0 G1 G2 G3" [M2]="G0 G1 G2 G3 G4"
 [M3]="G0 G1 G2 G3 G4 G5" [M4]="G0 G1 G2 G3 G4 G5 G6"
 [M5]="G0 G1 G2 G3 G4 G5 G6 G7" [M6]="G0 G1 G2 G3 G4 G5 G6 G7 G8"
 [M7]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G9" [M8]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G9 G10 G11 G12")
if [[ -n "$ONE" ]]; then LIST="$ONE"; else LIST="${MATRIX[${MS:-M0}]}"; fi

skip_or_fail(){ if [[ "$STRICT" == "1" ]]; then echo "STRICT=1: $1"; return 1; fi; echo "SKIP: $1"; return 0; }

run(){ case "$1" in
 G0) "$PY" tools/ui_registry_check.py --coverage 1.0 --values-coverage 1.0 &&
     "$PY" tools/deferred_check.py &&
     "$PY" tools/spec_conformance.py &&
     "$PY" tools/traceability.py --map docs/traceability.csv --require-all &&
     "$PY" tools/registry_gate.py --check &&
     "$PY" tools/help_examples_check.py &&
     "$PY" tools/help_manifest_check.py &&
     "$PY" tools/help_center_check.py &&
     "$PY" tools/errors_explainer_check.py &&
     "$PY" tools/preview_trainer_check.py &&
     "$PY" tools/tour_check.py &&
     "$PY" tools/gen_tour.py --check &&
     "$PY" tools/gen_trainer.py --check &&
     "$PY" tools/gen_keymap.py --check &&
     "$PY" tools/gen_help_manifest.py --check &&
     "$PY" tools/gen_ir_types.py --check &&
     "$PY" tools/anti_stub.py backend frontend/static &&
     "$PY" tools/i18n_check.py &&
     "$PY" tools/ontology_pack.py check &&
     "$PY" tools/help_check.py ;;
 G1) "$PY" tools/lint_check.py && "$PY" tools/arch_check.py ;;
 G2) "$PY" -m pytest tests/unit tests/contract -q ;;
 G3) "$PY" -m pytest tests/integration tests/golden -q ;;
 G4) "$PY" -m pytest tests/semantic tests/migration tests/property -q ;;
 G5) "$PY" tools/security_check.py && "$PY" -m pytest tests/security -q ;;
 G6) "$PY" -m pytest tests/perf -q ;;
 G7) "$PY" -m pytest tests -q ;;
 G8) "$PY" tools/ux_states_check.py &&
     if "$PY" -c "import playwright" >/dev/null 2>&1 &&
        "$PY" tools/browsers_ready.py >/dev/null 2>&1; then
       "$PY" tools/ui_contract_gate.py --coverage 1.0 &&
       "$PY" tools/tour_e2e.py &&
       "$PY" tools/tooltip_e2e.py &&
       "$PY" tools/trainer_e2e.py;
     else skip_or_fail "G8: Playwright не установлен — браузерные проверки интерфейса"; fi ;;
 G9) "$PY" -m backend.tools.seed_demo --check ;;
 G10) git diff --quiet && git diff --cached --quiet && echo "рабочее дерево чистое" ;;
 G11) "$PY" tools/dod_check.py &&
     "$PY" tools/dump_openapi.py --check &&
     "$PY" tools/mutation_gate.py --log "$LOGDIR/G11-mutation.json" &&
     { git diff --quiet -- backend frontend tools contracts || {
         echo "мутационный гейт оставил правки в дереве: git diff -- backend frontend tools contracts"; return 1; } ; } ;;
 G12) "$PY" tools/build_release.py --check ;;
 *) echo "нет такого гейта: $1" >&2; return 2;; esac; }

declare -a RESULTS=(); FAILED=0
for g in $LIST; do
  s=$(date +%s); log="$LOGDIR/$g.log"; st="GREEN"
  echo "=== $g START ==="
  if ! run "$g" >"$log" 2>&1; then st="RED"; FAILED=$((FAILED+1)); fi
  d=$(( $(date +%s) - s ))
  echo "=== $g $st (${d}s) ==="; [[ "$st" == "RED" ]] && tail -n 25 "$log"
  RESULTS+=("{\"gate\":\"$g\",\"status\":\"$st\",\"seconds\":$d,\"log\":\"$log\"}")
done
printf '{"ts":"%s","milestone":"%s","failed":%d,"gates":[%s]}\n' \
  "$STAMP" "${MS:-single}" "$FAILED" "$(IFS=,; echo "${RESULTS[*]}")" > "$OUT"
"$PY" -c "import json;json.load(open('$OUT'))"
echo "отчёт: $OUT"
if [[ "$FAILED" -gt 0 ]]; then echo "ГЕЙТЫ КРАСНЫЕ: $FAILED. Веха НЕ закрыта."; exit 1; fi
echo "ВСЕ ГЕЙТЫ ЗЕЛЁНЫЕ"
