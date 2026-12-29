#!/usr/bin/env bash
# Гейты UOEE Atlas v3.0: G1 данные, L0 сборка, L1 линтеры, L2 юнит, L3–L6 браузер, L7 упаковка.
#   bash ci/gates.sh            # прогон
#   bash ci/gates.sh --fast     # без браузерных гейтов (L3–L6 = SKIP)
#   STRICT=1 bash ci/gates.sh   # SKIP считается провалом
set -uo pipefail
cd "$(dirname "$0")/.."

PYTHON="${PYTHON:-../.venv/bin/python}"
[ -x "$PYTHON" ] || PYTHON=python3
FAST=0
[ "${1:-}" = "--fast" ] && FAST=1
STRICT="${STRICT:-0}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
REPORT="ci/gates-$STAMP.json"
mkdir -p ci
FAILED=0
declare -a ROWS=()

record() { # имя, статус, деталь
  ROWS+=("{\"gate\": \"$1\", \"status\": \"$2\", \"detail\": \"$3\"}")
  case "$2" in
    fail) FAILED=1 ;;
    skip) [ "$STRICT" = "1" ] && FAILED=1 ;;
  esac
}

run() { # имя, команда
  local name="$1"; shift
  echo "=== $name"
  if "$@"; then record "$name" pass "ok"; else record "$name" fail "$*"; fi
}

echo "=== G1 данные"
if $PYTHON tools/check_data.py --json ci/data.json; then
  record "G1 данные" pass "$($PYTHON -c "import json;f=json.load(open('ci/data.json'))['facts'];print(f\"{f['knowledge']['nodes']} узлов, {f['knowledge']['quiz']} вопросов, {f['sources']['files']} файлов, {f['registry']['items']} находок\")")"
else
  record "G1 данные" fail "см. вывод check_data"
fi

echo "=== L0 сборка и свежесть"
if ! $PYTHON tools/distill_library.py --check; then record "L0 библиотека" fail "distill --check"; fi
if ! $PYTHON tools/build_atlas.py --check; then record "L0 сборка" fail "build --check"; fi
[ "$FAILED" = "0" ] && record "L0 сборка и свежесть" pass "библиотека и dist совпадают с исходниками"

run "L1 линтеры" node tools/lint_atlas.mjs

echo "=== L2 юнит-тесты"
if node --test "tests/*.test.mjs" > ci/unit-$STAMP.log 2>&1; then
  SUMMARY="$(grep -E '^ℹ (tests|pass|fail)' ci/unit-$STAMP.log | tr '\n' ' ')"
  record "L2 юнит-тесты" pass "$SUMMARY"
else
  record "L2 юнит-тесты" fail "см. ci/unit-$STAMP.log"
fi

if [ "$FAST" = "1" ]; then
  for gate in "L3 браузер: базовый" "L4 браузер: взаимодействия" "L5 UX: контраст, цели, площадь" "L6 производительность"; do
    record "$gate" skip "--fast"
  done
else
  echo "=== L3–L6 браузерные гейты"
  if $PYTHON tools/ux_gate.py --strict > ci/ux-$STAMP.log 2>&1; then
    PASSED="$(grep -oE 'итог: [0-9]+/[0-9]+' ci/ux-$STAMP.log | tail -1)"
    record "L3 браузер: базовый" pass "$PASSED"
    record "L4 браузер: взаимодействия" pass "$PASSED"
    record "L5 UX: контраст, цели, площадь" pass "$PASSED"
    record "L6 производительность" pass "$PASSED"
  else
    tail -25 ci/ux-$STAMP.log || true
    record "L3–L6 браузерные гейты" fail "см. ci/ux-$STAMP.log"
  fi
fi

echo "=== L7 упаковка"
if $PYTHON tools/package_atlas.py --check > ci/pack-$STAMP.log 2>&1; then
  record "L7 упаковка" pass "$(tail -1 ci/pack-$STAMP.log)"
else
  record "L7 упаковка" fail "см. ci/pack-$STAMP.log"
fi

{
  echo "{"
  echo "  \"schema\": \"uoee.atlas.gates/2.0\","
  echo "  \"at\": \"$STAMP\","
  echo "  \"strict\": $STRICT,"
  echo "  \"failed\": $FAILED,"
  echo "  \"gates\": ["
  printf '    %s,\n' "${ROWS[@]}" | sed '$ s/,$//'
  echo "  ],"
  echo "  \"unverified\": ["
  echo "    \"Firefox и Safari не измерялись: браузерный гейт использует chromium\","
  echo "    \"мобильные жесты и печать PDF вне гейтов\","
  echo "    \"IndexedDB в приватном режиме не измерялась: используется fallback в память\""
  echo "  ]"
  echo "}"
} > "$REPORT"

echo
node -e "const r=require('./$REPORT'); for (const g of r.gates) console.log(g.status.toUpperCase().padEnd(5), g.gate, '—', g.detail); console.log('отчёт:', '$REPORT');" 2>/dev/null \
  || cat "$REPORT"
exit "$FAILED"
