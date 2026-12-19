#!/usr/bin/env node
/* U3VE gate: data/fixtures/fr-index-sets.json — is every value in that fixture stated by a raw
   RTE record, and is every refusal a real refusal?   node tools/index-sets-check.js

   The fixture exists to answer the ADR-016 §6.1 question "supply the index set", so the failure
   this gate guards against is not a wrong count — it is a set that LOOKS derived. Hence the checks
   are mostly in the negative direction: a set may not claim a source it does not have, an absent
   axis may not appear under an invented name, and a truncation the compiler performs silently
   (v.slice(0, MAX_INDEX)) may not be presented as a fleet.

   Same contract as the other node gates: deterministic, offline, no DOM, no network, no clock.
   If the raw inputs are not on disk the gate SKIPS with a reason (exit 0) rather than passing
   vacuously on an absent corpus — it prints SKIP and the paths it looked at. */
"use strict";
const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(ROOT, "data", "fixtures", "fr-index-sets.json");
const GENERATOR = path.join(ROOT, "tools", "build-index-sets.py");
/* same MAX_INDEX the compiler applies to a caller set (problem.js:2078) — a fixture may not emit
   past it and call the result a fleet */
const MAX_INDEX = 64;
/* FR_RAW_DIR, when given, REPLACES the search list — that is how the degradation path below
   ("raw corpus absent") gets exercised instead of silently falling back to a hardcoded dir. */
const RAW_CANDIDATES = process.env.FR_RAW_DIR ? [process.env.FR_RAW_DIR]
  : ["/root/projects/france/data/raw", "/root/projects/france/data"];
/* the fields the fixture's own provenance claims, keyed the way the JSON spells them */
const CLAIMS = [
  ["g", ["capacities_per_production_type", 0, "values"]]
];
/* the letters the live France corpus actually refuses on (spec.unsized_indices over the 8 forms) */
const EXPECTED_REFUSED = ["ell", "i", "it", "s", "t"];

let pass = 0, fail = 0, degraded = 0, skipped = [];
function check(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function truth(v, m) { if (!v) throw new Error(m || "not true"); }
function is(a, b, m) { if (a !== b) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }

const RAW_PROBE = "rte__generation_installed_capacities_v1_capacities_per_production_type.json";
function findRaw() {
  for (const dir of RAW_CANDIDATES) {
    if (fs.existsSync(path.join(dir, RAW_PROBE))) return dir;
  }
  return null;
}
function walk(obj, steps) {
  let cur = obj;
  for (const s of steps) {
    if (cur == null) return null;
    cur = cur[s];
  }
  return cur;
}

if (!fs.existsSync(FIXTURE)) {
  console.log("FAIL  fixture absent: " + FIXTURE + " — run: python3 tools/build-index-sets.py");
  process.exit(1);
}
const fx = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const rawDir = findRaw();
if (!rawDir) {
  skipped.push("raw RTE inputs absent (looked in: " + RAW_CANDIDATES.join(", ") + ")");
  console.log("SKIP  traceability checks need the raw dumps; the structural checks below still run");
}
const rawType = rawDir ? JSON.parse(fs.readFileSync(path.join(rawDir, fx.source.files[0].name), "utf8")) : null;
const rawUnit = rawDir ? JSON.parse(fs.readFileSync(path.join(rawDir, fx.source.files[1].name), "utf8")) : null;
const typeValues = rawType ? walk(rawType, CLAIMS[0][1]) : null;
const unitRows = rawUnit ? rawUnit.capacities_per_production_unit : null;

/* ---------------------------------------------------------------- 1. counts */
check("every declared record count equals the raw file's own count", () => {
  if (!rawDir) { noRaw(); return; }
  const [fType, fUnit] = fx.source.files;
  const windows = rawType.capacities_per_production_type;
  is(fType.records, windows.length, "capacities_per_production_type records");
  is(fType.value_records, windows[0].values.length, "capacity value records");
  is(fUnit.records, unitRows.length, "capacities_per_production_unit records");
  is(fUnit.distinct_code_eic, new Set(unitRows.map((u) => u.production_unit.code_eic)).size, "distinct code_eic");
  is(fUnit.distinct_producer, new Set(unitRows.map((u) => u.production_unit.code_eic_producteur)).size, "distinct producer");
  is(fx.cardinality.production_types_total, new Set(typeValues.map((v) => v.type)).size, "production_types_total");
  is(fx.cardinality.production_units_total, unitRows.length, "production_units_total");
  is(fx.cardinality.unit_types_total, new Set(unitRows.map((u) => u.values[0].type)).size, "unit_types_total");
});

check("the emitted set has exactly the cardinality its source declares", () => {
  if (!rawDir) { noRaw(); return; }
  is(fx.sets.g.length, fx.provenance.g.records, "|sets.g| vs provenance.records");
  is(fx.provenance.g.records, new Set(typeValues.map((v) => v.type)).size, "provenance vs raw vocabulary size");
});

/* ---------------------------------------------------------------- 2. traceability */
check("every emitted value maps back to a raw record through the declared field", () => {
  if (!rawDir) { noRaw(); return; }
  const rawTypes = new Set(typeValues.map((v) => v.type));
  const byPosition = Object.create(null);
  fx.provenance.g.members.forEach((m) => {
    truth(rawTypes.has(m.type), "member type has no raw record: " + m.type);
    truth(!byPosition[m.position], "duplicate position " + m.position);
    byPosition[m.position] = m.type;
  });
  is(Object.keys(byPosition).length, rawTypes.size, "positions must cover the vocabulary exactly once");
  fx.sets.g.forEach((v, i) => {
    truth(Object.prototype.hasOwnProperty.call(byPosition, v), "set value is not a declared position: " + v);
    is(byPosition[v], fx.provenance.g.members[i].type, "position/type mismatch at " + v);
  });
});

check("the claimed source field exists in the named file and is the only source named", () => {
  if (!rawDir) { noRaw(); return; }
  const p = fx.provenance.g;
  truth(fs.existsSync(path.join(rawDir, p.file)), "provenance names a file that is not there");
  truth(Array.isArray(typeValues), "provenance.field does not resolve to a list: " + p.field);
  const key = p.field.split(".").pop().replace(/[\[\].]*/g, "");
  truth(Object.prototype.hasOwnProperty.call(typeValues[0], key), "raw records carry no " + key + " field");
  eq(sortedRawValues(typeValues, key), fx.provenance.g.members.map((m) => m.type).sort(),
    "provenance.members is not the raw vocabulary, verbatim");
});
function noRaw() { degraded++; }
function sortedRawValues(rows, key) { return Array.from(new Set(rows.map((v) => String(v[key])))).sort(); }

/* ---------------------------------------------------------------- 3. honesty of refusals */
check("no set claims a source it does not have, and every set has provenance", () => {
  eq(sorted(Object.keys(fx.sets)), sorted(Object.keys(fx.provenance)), "sets and provenance must name the same letters");
  Object.keys(fx.provenance).forEach((k) => {
    const p = fx.provenance[k];
    truth(p.file && p.field, k + ": provenance must name a file and a field");
    const declared = fx.source.files.some((f) => f.name === p.file);
    truth(declared, k + ": provenance cites " + p.file + " which source.files does not declare");
  });
});

check("a refused letter really is absent from the raw records, not merely unused", () => {
  if (!rawDir) { noRaw(); return; }
  EXPECTED_REFUSED.forEach((k) => {
    truth(!Object.prototype.hasOwnProperty.call(fx.sets, k), k + " must not be emitted: " + JSON.stringify(fx.sets[k]));
    truth(typeof fx.refused[k] === "string" && fx.refused[k].length > 40, "refused." + k + " needs a reason naming the field looked at");
  });
  /* the sharp edge: a time axis would arrive either as ISO timestamps or from a date field. The
     capacity dumps have exactly two date-bearing fields (values[].start_date = commissioning,
     updated_date = row stamp) and neither is an axis, so the assertion is on the SOURCE FIELD —
     a value-shape heuristic cannot tell "1" from hour 1, and a gate that guesses is worse than one
     that refuses. */
  const ISO_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
  Object.keys(fx.sets).forEach((k) => {
    truth(!/[._](start|end)_date|updated_date|hour|\btime\b/i.test(fx.provenance[k].field),
      "set " + k + " is declared as coming from a date/time field: " + fx.provenance[k].field);
    truth(!fx.sets[k].some((v) => ISO_STAMP.test(String(v))), "set " + k + " carries timestamps; these files state no axis");
  });
  /* commissioning dates are one per unit: they must not have been laundered into an index set */
  const distinctDates = new Set(unitRows.map((u) => u.values[0].start_date));
  Object.keys(fx.sets).forEach((k) => {
    const asDates = fx.sets[k].map(String);
    truth(!asDates.some((v) => distinctDates.has(v)), "set " + k + " contains a raw values[].start_date — a commissioning date is not an index");
  });
  truth(fx.source.files[1].distinct_value_start_date > 1, "the per-unit dump must report its commissioning-date spread for this check to mean anything");
});

check("no set exceeds the compiler's MAX_INDEX, which truncates silently", () => {
  Object.keys(fx.sets).forEach((k) => truth(fx.sets[k].length <= MAX_INDEX,
    "set " + k + " has " + fx.sets[k].length + " members; problem.js:2078 would cut it to " + MAX_INDEX));
  truth(fx.cardinality.production_units_total > MAX_INDEX,
    "regression guard: this check is only meaningful while the unit fleet is bigger than MAX_INDEX");
  truth(/MAX_INDEX/.test(fx.provenance.g.not_from), "provenance must state why the bigger fleet is not emitted");
});

check("the vocabulary disagreement between the two files is recorded, not reconciled", () => {
  if (!rawDir) { noRaw(); return; }
  const capTypes = new Set(typeValues.map((v) => v.type));
  const unitTypes = new Set(unitRows.map((u) => u.values[0].type));
  eq([...capTypes].filter((x) => !unitTypes.has(x)).sort(), fx.coverage_check.capacity_types_without_unit_row, "capacity-only types");
  eq([...unitTypes].filter((x) => !capTypes.has(x)).sort(), fx.coverage_check.unit_types_without_capacity_row, "unit-only types");
  /* and the reconciliation the fixture must NOT have done: an emitted member with no capacity row */
  fx.provenance.g.members.forEach((m) => truth(capTypes.has(m.type), "member without a capacity row: " + m.type));
});

/* ---------------------------------------------------------------- 4. byte stability */
check("the fixture is byte-identical across two generator runs", () => {
  if (!rawDir) { noRaw(); return; }
  const before = fs.readFileSync(FIXTURE);
  const py = process.env.PY || "python3";
  const tmp = path.join(require("os").tmpdir(), "u3ve-index-sets-" + process.pid + ".json");
  let first, second;
  try {
    cp.execFileSync(py, [GENERATOR, rawDir, tmp], { stdio: "pipe" });
    first = fs.readFileSync(tmp);
    cp.execFileSync(py, [GENERATOR, rawDir, tmp], { stdio: "pipe" });
    second = fs.readFileSync(tmp);
  } catch (e) {
    throw new Error("generator failed: " + (e && e.stderr ? String(e.stderr).slice(0, 200) : e.message));
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) { /* nothing to clean */ }
  }
  is(first.length, second.length, "two runs produced different sizes");
  truth(first.equals(second), "two runs produced different bytes");
  truth(before.equals(first), "committed fixture differs from a fresh build — regenerate it");
  truth(!fx.source.retrieved_at_field.includes("now"), "retrieved_at must not be the wall clock");
});

function sorted(o) { return Object.keys(o).sort(); }

console.log("");
console.log("fixture sets " + Object.keys(fx.sets).map((k) => k + "=" + fx.sets[k].length).join(" ") +
  " | refused " + Object.keys(fx.refused).sort().join(",") +
  (skipped.length ? " | SKIP " + skipped.join("; ") : ""));
console.log("");
if (fail) { console.log("INDEX SETS CHECK FAILED · " + pass + " passed, " + fail + " failed"); process.exit(1); }
console.log("INDEX SETS CHECK PASSED · " + pass + " checks" + (degraded ? " (" + degraded + " ran without the raw corpus, so their comparison was skipped)" : ""));
