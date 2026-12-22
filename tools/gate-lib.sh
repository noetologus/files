#!/usr/bin/env bash
# Shared gate plumbing for tools/gates.sh and tools/aeos-gates.sh.
# Sourced, never executed. No `set -e` here on purpose: a gate must be able to
# fail without killing the run, because a half-run reads like a pass.
#
# State owned by the caller: FAILED=(), E2E_RUN / E2E_SKIP / E2E_FAIL counters.

UNIVERSAL="${UNIVERSAL:-/root/projects/universal}"
ROOT="${ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

banner() { printf '\n== %s\n' "$1"; }

mark_failed() { FAILED+=("$1"); }

GATE_REPORT_FILE="${GATE_REPORT_FILE:-$ROOT/artifacts/gates-report.tsv}"
record_gate() {  # record_gate <gate> <status> <rc> <detail>
  mkdir -p "$(dirname "$GATE_REPORT_FILE")"
  printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" >> "$GATE_REPORT_FILE"
}

# node_gate <label> <file.js>  — a checker that does not exist yet is a visible
# SKIP, not a silent no-op: tracks run in parallel and add checkers over time.
node_gate() {
  local label="$1" script="tools/$2"
  if [[ ! -f "$script" ]]; then
    printf '[SKIP] %s — %s does not exist yet\n' "$label" "$script"
    record_gate "$label" "SKIP" "0" "missing $script"
    return 0
  fi
  if ! command -v node >/dev/null 2>&1; then
    printf '[FAIL] %s — node is not available\n' "$label"
    mark_failed "$label"
    return 1
  fi
  local out rc
  out=$(node "$script" 2>&1); rc=$?
  if [[ $rc -eq 0 ]]; then
    printf '[PASS] %s · %s\n' "$label" "$(printf '%s' "$out" | tail -1)"
    record_gate "$label" "PASS" "0" "$(printf '%s' "$out" | tail -1)"
  else
    printf '[FAIL] %s (%s, rc=%s)\n' "$label" "$script" "$rc"
    printf '%s\n' "$out" | tail -8 | sed 's/^/       /'
    mark_failed "$label"
    record_gate "$label" "FAIL" "$rc" "$(printf '%s' "$out" | tail -1)"
  fi
  return $rc
}

# py_gate <label> <script> [args...] — same contract for python gates.
py_gate() {
  local label="$1" script="$2"; shift 2
  if [[ ! -f "$script" ]]; then
    printf '[SKIP] %s — %s does not exist yet\n' "$label" "$script"
    return 0
  fi
  local py="${PY:-$(command -v python3 || true)}"
  if [[ -z "$py" ]]; then
    printf '[SKIP] %s — no usable python3\n' "$label"
    return 0
  fi
  local out rc
  out=$("$py" "$script" "$@" 2>&1); rc=$?
  if [[ $rc -eq 0 ]]; then
    printf '[PASS] %s · %s\n' "$label" "$(printf '%s' "$out" | tail -1)"
    record_gate "$label" "PASS" "0" "$(printf '%s' "$out" | tail -1)"
  else
    printf '[FAIL] %s (%s, rc=%s)\n' "$label" "$script" "$rc"
    printf '%s\n' "$out" | tail -10 | sed 's/^/       /'
    mark_failed "$label"
    record_gate "$label" "FAIL" "$rc" "$(printf '%s' "$out" | tail -1)"
  fi
  return $rc
}

# pick_python — echo an interpreter that can import playwright, else fail.
# Order: $U3VE_PYTHON, the active venv, the project venv, the shared universal
# venv, whatever python3 is on PATH. The project venv matters: without it a
# checkout that installed Playwright locally reported "no playwright" and the
# eleven browser gates were skipped under a green summary.
pick_python() {
  local candidates=() py
  [[ -n "${U3VE_PYTHON:-}" ]] && candidates+=("$U3VE_PYTHON")
  [[ -n "${VIRTUAL_ENV:-}" && -x "$VIRTUAL_ENV/bin/python" ]] && candidates+=("$VIRTUAL_ENV/bin/python")
  local d="$ROOT"
  for _ in 1 2 3; do
    [[ -x "$d/.venv/bin/python" ]] && candidates+=("$d/.venv/bin/python")
    d="$(dirname "$d")"
  done
  [[ -x "$UNIVERSAL/.venv/bin/python" ]] && candidates+=("$UNIVERSAL/.venv/bin/python")
  candidates+=("$(command -v python3 || true)")
  for py in "${candidates[@]}"; do
    [[ -n "$py" && -x "$py" ]] || continue
    if "$py" -c 'import playwright' >/dev/null 2>&1; then
      printf '%s\n' "$py"
      return 0
    fi
  done
  return 1
}

# playwright_ready <py> — 0 when a browser install is also visible; exports
# PLAYWRIGHT_BROWSERS_PATH from the universal tree when nothing else set it.
playwright_ready() {
  local py="$1"
  if [[ -z "$py" ]]; then
    printf 'no python with playwright found (tried %s)\n' \
      "$(pick_python --list 2>/dev/null || echo '\$U3VE_PYTHON, .venv, python3')"
    return 1
  fi
  if [[ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" && -d "$UNIVERSAL/.browsers" ]]; then
    export PLAYWRIGHT_BROWSERS_PATH="$UNIVERSAL/.browsers"
  fi
  local where="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
  if [[ ! -d "$where" ]]; then
    # A system Chromium is enough: the gates fall back to executable_path when
    # Playwright's own browser cache is absent (common in CI images).
    local system="${U3VE_CHROMIUM:-$(command -v chromium || command -v chromium-browser || command -v google-chrome || true)}"
    if [[ -n "$system" && -x "$system" ]]; then
      export U3VE_CHROMIUM="$system"
      printf 'python=%s browsers=system:%s\n' "$py" "$system"
      return 0
    fi
    printf 'playwright found (%s) but no browser dir at %s and no system chromium\n' "$py" "$where"
    return 1
  fi
  printf 'python=%s browsers=%s\n' "$py" "$where"
  return 0
}

# note_gate <label> <script> [args...] — runs a check but never blocks: used for
# generated files this track may not write (assets/**). The finding is printed.
note_gate() {
  local label="$1" script="$2"; shift 2
  [[ -f "$script" ]] || { printf '[SKIP] %s — %s does not exist yet\n' "$label" "$script"; return 0; }
  local py="${PY:-$(command -v python3 || true)}"
  [[ -n "$py" ]] || { printf '[SKIP] %s — no usable python3\n' "$label"; return 0; }
  local out rc
  out=$("$py" "$script" "$@" 2>&1); rc=$?
  if [[ $rc -eq 0 ]]; then
    printf '[NOTE] %s · %s\n' "$label" "$(printf '%s' "$out" | tail -1)"
  else
    printf '[NOTE] %s — NOT BLOCKING: %s\n' "$label" "$(printf '%s' "$out" | grep -m1 -E '^\[(STALE|FAIL)\]' || printf 'rc=%s' "$rc")"
  fi
  return 0
}
