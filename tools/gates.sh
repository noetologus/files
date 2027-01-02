#!/usr/bin/env bash
# Full quality gate for the U3VE stand.
#
#   bash tools/gates.sh              # node gates + packaging gates + browser E2E
#   bash tools/gates.sh --fast       # browser pass not attempted (reason printed)
#   STRICT=1 bash tools/gates.sh     # a skipped browser gate counts as a failure
#   U3VE_PYTHON=/path/to/python      # override the playwright interpreter search
#
# The blind zone this file used to have: each Playwright gate prints its own
# "SKIP …" and returns 0, so on a machine without Playwright `gates.sh` shouted
# "ALL GATES PASSED" while running zero browser checks. Now the interpreter is
# auto-selected (universal venv first, it carries Playwright), every gate is
# classified [PASS]/[SKIP]/[FAIL] with a reason, counted in
# "e2e: run X, skipped Y, failed Z", and STRICT promotes skips to failures.
set -uo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=gate-lib.sh
source "$(dirname "$0")/gate-lib.sh"
START_TS=$(date +%s)
export GATE_REPORT_FILE="$PWD/artifacts/gates-report.tsv"
mkdir -p "$(dirname "$GATE_REPORT_FILE")"
: > "$GATE_REPORT_FILE"

FAST=0
[[ "${1:-}" == "--fast" ]] && FAST=1
STRICT="${STRICT:-0}"

FAILED=()
E2E_RUN=0
E2E_SKIP=0
E2E_FAIL=0

E2E_GATES=(e2e deep-e2e ingest-e2e ui-audit ui-theme-audit data-e2e synthesis-e2e nexus-e2e scroll-e2e solver-plus-e2e handoff-nav-e2e engine-serve-check theme-consistency llm-panel-e2e llm-relay-e2e workbench-e2e workbench-dialogs-e2e workbench-v324-e2e workbench-v325-e2e studio-handoff-e2e dead-node-crawl)

skip_e2e() {  # skip_e2e <reason> [count]
  local count="${2:-${#E2E_GATES[@]}}"
  printf '[SKIP] browser gates — %s\n' "$1"
  E2E_SKIP=$((E2E_SKIP + count))
  record_gate "browser gates" "SKIP" "0" "$1"
  [[ "$STRICT" == "1" ]] && mark_failed "browser gates skipped under STRICT ($count)"
  return 0
}

banner "node gates"
node_gate "lint-all"    lint-all.js
# v31 constructor: Nexus edit → journal op, presentation sidecar, deterministic
# quality rules and the sandboxed apply flow.
node_gate "v31-constructor" ../tests/test_v31_constructor.mjs
# v32 CAL: concept registry, alignment, boundary/assumption ledger, and the
# semantic gates that must stay pure and tested.
node_gate "v32-semantic"    ../tests/test_v32_semantic.mjs
node_gate "v32-adequacy"    ../tests/test_v32_adequacy.mjs
node_gate "v32-llm-quality" ../tests/test_v32_llm_quality.mjs
node_gate "v32-refs"        ../tests/test_v32_refs.mjs
node_gate "v32-tabs"        ../tests/test_v32_tabs.mjs
# v32.5: JSON repair, bracket units + SI gate, solver return, CIM, page contracts
node_gate "v32.5-contracts"  ../tests/test_v325_contracts.mjs
# v32.6: [unit] in expressions, stand handoff mirror, unique Z labels, wire
node_gate "v32.6-contracts"  ../tests/test_v326_contracts.mjs
node_gate "atlas-node"        ../tests/test_atlas_node.mjs
node_gate "complexity-ratchet" complexity.js --ratchet
node_gate "complexity-owned"  complexity-ratchet.js
node_gate "dist-parity"       dist-parity.js
node_gate "error-codes"       error-code-completeness.js
node_gate "uncovered-module"  uncovered-module.js
node_gate "perf-budget"       perf-budget.js
node_gate "v32-llm-bindings" ../tests/test_v32_llm_bindings.mjs
node_gate "semantic-purity" semantic-purity.js
node_gate "cal-coverage"    cal-coverage.js
# v32.3 R-8.3: every ontology type is in the palette, has a template, is accepted
# by the journal and materialized by a gate, and an isolated component is
# detected (RW-07) instead of ignored.
node_gate "component-coverage" component-coverage.js
# v32.3 R-8.2: CAL hardening fixtures (double-count, fidelity L0↔L3, unidentifiable,
# emergent loop, assumption conflict, time-semantics) + certificate replay on two
# machines. Needs artifacts/certificate-replay.json, which lint-all produces first.
py_gate "v32-cal"       tests/test_v32_cal.py
node_gate "dead-button"     dead-button.js
# v31 adapter/SSOT contracts: one editEvent → one op, the journal is the only
# writer, every tab mounts, every op kind has a UI path and a test.
node_gate "adapter-contract" adapter-contract.js
node_gate "ssot"            ssot-check.js
node_gate "tab-integrity"   tab-integrity.js
node_gate "op-coverage"     op-coverage.js
# v31 DEP-04: one version everywhere, and a manifest of the release tree.
node_gate "version-parity"  version-parity.js
node_gate "coverage"        coverage-gate.js
py_gate "build-manifest" tools/build-manifest.py --check
node_gate "lint"        lint.js
node_gate "v21-tests"   ../tests/run.js
# v32.3 R-8.1: the ten modules the reference-coverage gate named uncovered are
# exercised headless (DOM shim) — telemetry bound, chart basis dispatch, engine
# registry idle state, handoff journal bound, holo3d fail-closed.
node_gate "module-coverage" ../tests/test_v323_module_coverage.js
# solver-plus: HiGHS LP/MIP/QP, fallback provenance and the handoff envelope.
# The base archive deliberately omits the 4.1 MiB engine payload; the test must
# be a visible SKIP there, not a red gate for a feature that was not shipped.
if [[ -f assets/engines/highs/highs-adapter.mjs ]]; then
  node_gate "solver-plus" ../tests/test_solver_plus.mjs
else
  printf '[SKIP] solver-plus — base archive has no HiGHS adapter payload\n'
fi
# large-import: a 24 MB Mathesis report must yield its bank without parsing the source.
# solver-v291: the five v29.1 regressions — DAE aliases and the integrator watchdog
# (BUG-08), MILP integrality in the certificate (BUG-09), the NLP active boundary and
# the KKT verdict (BUG-10), Explore coverage gaps (BUG-11), @data series names (BUG-12).
node_gate "solver-v291" ../tests/test_solver_v291.mjs
# solver-v292: DEFECT-01..04 — mixed quadratic/trig routing and the AST objective
# check, feasibility restoration on linear + quadratic rows, one integrality
# tolerance shared with the adapter, Explore sweep vs @output.
node_gate "solver-v292" ../tests/test_solver_v292.mjs
# solver-v293: the industrial-audit defects — no-objective status, MW+kW unit
# scale, `name [unit] = value` parsing, the handoff strip/mode choice, the
# binding unit gate, the Nexus extractor names/bounds, and the assignment target
# that kept its pre-solve value.
node_gate "solver-v293" ../tests/test_v293_defects.mjs
# llm-contract: the v30 task envelope, the quote/span evidence gate, the
# homogeneity verdict computed by the unit algebra, the merge that may only add,
# and named connections with a separate key slot.
node_gate "llm-contract" ../tests/test_v30_llm.mjs
# llm-transport: the v29.4 BYOK round trip over real HTTP in three dialects.
node_gate "llm-transport" ../tests/test_v294_llm.mjs
# llm-v297: per-profile keys, quirks, test matrix, chunking, repair, merge fixes.
node_gate "llm-v297" ../tests/test_v297_llm.mjs
node_gate "large-import" large-import-check.js
# audit-static: product-level checks a syntax linter cannot make — duplicate scripts, broken
# local refs, CSP, postMessage origin, unsafe HTML, docs/memory drift, orphan modules.
node_gate "audit-static" audit-static.js
# interface: every in-page anchor, aria reference, label/datalist target resolves and the
# HTML tag stack is balanced. Static audit covers syntax/CSP; this covers the click path.
py_gate "interface" tools/interface-check.py
# asset-versions: every ?v= is the content hash of its file, so a changed module
# can never be served from a week-old browser cache under the same URL.
py_gate "asset-versions" tools/asset-versions.py --check
# security: the invariants a static product can prove offline (no eval/new Function, no secret,
# no remote script, CSP, postMessage surfaces). Warnings are review items, not failures.
node_gate "security"    security-check.js
node_gate "smoke"       smoke.js
node_gate "sim"         sim-check.js
node_gate "universal"   universal-check.js
node_gate "modular"     modular-check.js
node_gate "ingest"      ingest-check.js
node_gate "data"        data-check.js
node_gate "synthesis"   synthesis-check.js
node_gate "nexus"       nexus-check.js
node_gate "atlas-synth" atlas-synth-check.js
node_gate "atlas-system"  atlas-system-check.js
node_gate "latex" latex-check.js
node_gate "symbolic"   symbolic-check.js
node_gate "propagate"    propagate-check.js
node_gate "problem-lift"  problem-lift-check.js
node_gate "ident"     ident-check.js
node_gate "graph" graph-check.js
node_gate "kernel"  kernel-check.js
node_gate "mathesis" mathesis-check.js
# anti-fixture: production code may not know the evaluation corpus (F-01 values,
# fixture identifiers, or runtime reads of tests/eval). Parsed with Acorn.
node_gate "anti-fixture" gates/anti-fixture.js
node_gate "tz-acceptance" tz-acceptance.js
node_gate "solver" solver-check.js
node_gate "ui-binding"  ui-binding-check.js
# scroll-tex: TeX contract surface + built artifacts must carry KaTeX, scroll.css and the modes.
node_gate "scroll-tex"  scroll-tex-check.js
# gaps: the refusal→question census (TZ_V17 §C5) — arithmetic closure, anti-fabrication
# (no yield claim for an unsourced axis), and proof the panel is really shipped.
node_gate "gaps"        gaps-check.js
# coupling: the typed CouplingContract layer (TZ_V17 §C5 item 4) — the register must re-derive from the
# payload in two languages, and nothing may become an edge without evidence (INV-1/а/в/г/д).
node_gate "coupling"    coupling-check.js
# index-sets: the fixture and every value in it must trace to a raw RTE record; the measure
# gate is a report — it self-skips while assets/synth/problem.js lives only on v17-wip.
node_gate "index-sets"  index-sets-check.js
node_gate "index-sets-measure" index-sets-measure.js
# problem: ADR-016 compiler contract — refusals name an index, no invented cardinality, no
# optimal over a lost atom, deterministic output.
node_gate "problem"     problem-check.js
# poee: problem ontology engineering environment — synthetic atlas, typed relations, sparse
# tensor projection, ranking, seven engineering gates, traceability and AI-proposes-only.
node_gate "poee"        poee-check.js
# irmi: contracts, Linker, Runner, Lens and the 16 P0.1 mutants + scenarios.
node_gate "irmi"        ../tests/test_irmi.js
# irmi-reality: P0.2 typed record, signature, DDD, formal alignment and questions.
node_gate "irmi-reality" ../tests/test_irmi_reality.js
# poee-ports: typed Nexus discipline + category laws, partial functors and
# candidate pushouts. Pure, offline, deterministic.
node_gate "poee-ports" ../tests/test_ports_category.js
# ftp: side-B registry — 76 atoms, 20 formal passports, 12 operators, Kleene vetoes,
# composition adapters and the 40-question demo certificate.
py_gate "ftp"           ftp/run_checks.py
node_gate "ftp-ui"      ftp-check.js
# unify: the u3ve.system/1.0 layer (TZ V20 §3–4) — glued systems from scattered records,
# coverage closes over every author row, contradictions and index-open goals are named, and
# the layer owns no second solver (INV-3 checked by counting call sites).
node_gate "unify"       unify-check.js
# v30 workbench M1: API map, store, journal, refine, gates, migration,
# determinism, pack export and the S1 end-to-end stateHash contract.
node_gate "api-map"     api-map-check.js
node_gate "wb-store"    store-check.js
node_gate "wb-journal"  journal-check.js
node_gate "wb-refine"   refine-check.js
node_gate "wb-gates"    gates-check.js
node_gate "wb-migration" migration-check.js
node_gate "wb-security" v30-security-check.js
node_gate "wb-determinism" determinism-check.js
node_gate "wb-export"   export-check.js
node_gate "wb-s1"       s1-check.js
node_gate "wb-m2"       m2-check.js
# m3: X-RAY selection/zoom, [unit] layers, dynamic badges and a Solver export
# that resolves interp() profiles and closes the battery SOC in Solve/Simulate.
node_gate "wb-m3"       ../tests/test_v302_m3.js
node_gate "v301-hardening" ../tests/test_v301_hardening.mjs
# Qwen: DashScope International is direct/CORS-ready; the Token Plan host is a
# separate proxy-required preset. A loopback relay must receive X-LLM-Target and
# the key; model ids are verified against /models instead of guessed.
node_gate "llm-qwen" ../tests/test_v301_qwen.mjs
py_gate "llm-relay" tools/llm-relay-check.py
# v30.4: the Token Plan path end to end — the real relay process, a real
# upstream, Test -> Save -> Use across a reload, a refused model id and a
# dead relay that names itself instead of looking like a provider outage.
node_gate "llm-handoff-v304" ../tests/test_v304_handoff_llm.js

banner "packaging gates"
PY="$(command -v python3 || true)"
py_gate "standalone fresh (index)"     tools/build-standalone.py --check
py_gate "standalone fresh (synthesis)" tools/build-synthesis-standalone.py --check
py_gate "standalone fresh (nexus)"     tools/build-nexus-standalone.py --check
py_gate "standalone fresh (solver)"    tools/build-solver-standalone.py --check
if [[ -f assets/engines/highs/highs.wasm ]]; then
  py_gate "standalone fresh (solver plus)" tools/build-solver-plus-standalone.py --check
else
  printf '[SKIP] standalone fresh (solver plus) — base archive has no engine payload\n'
fi
py_gate "package manifest + coverage"  tools/package.py --check
py_gate "archive completeness"         tools/archive-check.py
py_gate "deploy tree links"           tools/deploy-site.py --check dist
node_gate "deploy-check"             deploy-check.js
# v32.4 R-1.2b: the deployed stand is the built tree byte for byte (root<->dist
# manifest parity + deploy-check --live against artifacts/live-target.json).
node_gate "live-parity"              live-parity.js
py_gate "deploy tree fresh"           tools/deploy-fresh-check.py
py_gate "embed bundle freshness" tools/build-embed.py --check

banner "browser gates"
if [[ $FAST -eq 1 ]]; then
  skip_e2e "--fast given, ${#E2E_GATES[@]} gates not run"
else
  E2E_PY="$(pick_python || true)"
  if ready_line="$(playwright_ready "$E2E_PY")"; then
    echo "$ready_line"
    for gate in "${E2E_GATES[@]}"; do
      script="tools/$gate.py"
      if [[ ! -f "$script" ]]; then
        printf '[SKIP] %s — %s does not exist yet\n' "$gate" "$script"
        record_gate "$gate" "SKIP" "0" "missing $script"
        E2E_SKIP=$((E2E_SKIP + 1))
        continue
      fi
      out=$("$E2E_PY" "$script" 2>&1); rc=$?
      skip_line=$(printf '%s\n' "$out" | grep -m1 '^SKIP' || true)
      if [[ -n "$skip_line" ]]; then
        printf '[SKIP] %s — %s\n' "$gate" "${skip_line#SKIP }"
        record_gate "$gate" "SKIP" "0" "${skip_line#SKIP }"
        E2E_SKIP=$((E2E_SKIP + 1))
        [[ "$STRICT" == "1" ]] && mark_failed "$gate skipped under STRICT"
      elif [[ $rc -ne 0 ]]; then
        printf '[FAIL] %s (%s, rc=%s)\n' "$gate" "$script" "$rc"
        printf '%s\n' "$out" | tail -8 | sed 's/^/       /'
        E2E_FAIL=$((E2E_FAIL + 1)); mark_failed "$gate"
        record_gate "$gate" "FAIL" "$rc" "$(printf '%s' "$out" | tail -1)"
      else
        printf '[PASS] %s · %s\n' "$gate" "$(printf '%s' "$out" | tail -1)"
        record_gate "$gate" "PASS" "0" "$(printf '%s' "$out" | tail -1)"
        E2E_RUN=$((E2E_RUN + 1))
      fi
    done
  else
    skip_e2e "$ready_line"
  fi
fi

banner "summary"
if command -v python3 >/dev/null 2>&1; then
  python3 tools/gate-report.py --tsv "$GATE_REPORT_FILE" --json artifacts/gates-report.json || true
fi
if [[ $FAST -eq 0 ]]; then
  py_gate "pre-release" tools/pre-release-check.py
  if command -v python3 >/dev/null 2>&1; then
    python3 tools/gate-report.py --tsv "$GATE_REPORT_FILE" --json artifacts/gates-report.json || true
  fi
fi
printf 'e2e: run %s, skipped %s, failed %s\n' "$E2E_RUN" "$E2E_SKIP" "$E2E_FAIL"
ELAPSED=$(( $(date +%s) - START_TS ))
printf 'total: %ss\n' "$ELAPSED"
if [[ ${#FAILED[@]} -gt 0 ]]; then
  printf 'failed gates: %s\n' "${FAILED[*]}"
  echo "*** GATES FAILED"
  exit 1
fi
echo "ALL GATES PASSED"
echo "*** PASSED"
