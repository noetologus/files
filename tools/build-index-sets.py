#!/usr/bin/env python3
r"""Derive the index sets the problem compiler (ADR-016) needs from real RTE capacity data.

    python3 tools/build-index-sets.py [raw_dir] [out.json]

Reads the two RTE installed-capacity dumps and writes data/fixtures/fr-index-sets.json, the
object a caller passes as `compileProblem(tex, {indexSets: …})`.

What this file is allowed to assert, and what it is not:

  * `g` (the generator fleet) IS derivable: the per-production-type dump carries exactly the
    enumerated production types with an installed capacity in a stated annual window, and the
    per-production-unit dump carries 179 units that reference the same vocabulary. A LaTeX row
    that writes `\sum_g` over a fleet therefore has a real cardinality behind it.
  * `t` (time) is NOT in either file. The per-type dump has ONE window (2025-01-01 → 2026-01-01);
    the per-unit dump's `start_date` is a commissioning date, one per unit, 47 distinct values —
    not a planning horizon. `i`, `s`, `ell` and `it` have no source here either. Each of those is
    recorded under `refused` with the field that was looked at. Inventing an hourly axis to raise
    the compile yield is the exact failure ADR-016 §5 forbids and INV-1 names.
  * The unit list is reported as a COUNT, not as an enumerated set: the compiler caps an index set
    at MAX_INDEX = 64 (`v.slice(0, MAX_INDEX)`) and a 179-member fleet would be silently truncated
    to 64 generators — a dimension nobody wrote down. `cardinality.production_units_total` states
    what exists; `sets.g` states only what can be enumerated without truncation.

Why `g` is emitted as ordinal positions with the type names in `provenance`, not as the RTE
type strings themselves — measured with the compiler copied out of `v17-wip/problem-compiler`:

    g = ["BIOMASS", …, "WIND_ONSHORE"]   dispatch form → kind `unknown`, rows 61/61 read,
                                          refusal `decision-unbound` (no slots harvested);
    g = ["biomass", …, "wind_onshore"]   dispatch form → kind `LP`, but only 7 of the 15
                                          members become slots, because `isSlotOf` accepts a
                                          single `[A-Za-z0-9]+` tail (problem.js:1930) and
                                          `hydro_pumped_storage` has three segments;
    g = [1, …, 15]                       dispatch form → kind `LP`, 15 slots, 61/61 rows read.

The folded-label variant is the dangerous one: it compiles, and compiles to a 15-fleet LP with 7
columns. Ordinals carry the cardinality the data actually states and leave the identity of each
member in `provenance.g.members`, so nothing is invented and the dimension is right.

Determinism: stdlib only, no network, no clock, no randomness, sorted keys, `ensure_ascii=False`.
`retrieved_at` is the newest `updated_date` the DATA declares, never `now()` — two runs on the same
inputs must produce the same bytes. Verified by tools/index-sets-check.js.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = Path("/root/projects/france/data/raw")
OUT = ROOT / "data" / "fixtures" / "fr-index-sets.json"
SCHEMA = "u3ve.indexsets/1.0"

TYPE_FILE = "rte__generation_installed_capacities_v1_capacities_per_production_type.json"
UNIT_FILE = "rte__generation_installed_capacities_v1_capacities_per_production_unit.json"

# Why each letter the France corpus actually sums over is supplied or refused. The letters come
# from the compiler's own refusals (spec.unsized_indices), not from a guess at what a model
# "should" have: g, t, s, i, ell, it.
REFUSED = {
    "t": ("no hourly or daily axis exists in either capacity file. The per-type dump carries one "
          "window (2025-01-01 → 2026-01-01); the per-unit dump's values[].start_date is the "
          "commissioning date of that unit (47 distinct dates over 179 units), not a planning "
          "horizon. A 24-point axis would be invented, and ADR-016 §7.2 already rejects the "
          "reader's 0..24 default for the same reason. Measured worse than useless: supplying a "
          "real 24-slot timestamp axis (from the 15-minute generation dump, a third file) turned "
          "the MPC form's refusal `index-sum=2` into `unparsable=48` and took the stochastic form "
          "from 2 read rows to 0 — the axis multiplies a row pattern the statement cannot size, "
          "and the expansion breaks the parse."),
    "s": ("scenario index of the two-stage recourse form. RTE installed capacities carry no "
          "scenario structure; no field in either file enumerates scenarios."),
    "i": ("unit/portfolio index of the risk and unit-commitment forms. The per-unit file names "
          "179 production units, but the statements sum `i` over a decision family the node "
          "never ties to a unit list, and 179 > the compiler's MAX_INDEX = 64, so enumerating it "
          "here would truncate a fleet the statement did not size. Refused, with the count "
          "reported under cardinality instead."),
    "ell": ("loss-line index. Neither capacity file describes network lines; that is the "
            "physical-flow dump, which is out of scope for this fixture."),
    "it": ("the folded `i,t` pair of the unit-commitment form; refused because both of its "
           "factors are refused (`i` truncated, `t` absent)."),
}


def load(path: Path) -> dict:
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def digest(path: Path) -> tuple[str, int]:
    raw = path.read_bytes()
    return hashlib.sha256(raw).hexdigest(), len(raw)


def main(argv: list[str]) -> int:
    raw_dir = Path(argv[0]) if len(argv) > 0 else RAW_DIR
    out = Path(argv[1]) if len(argv) > 1 else OUT

    type_path = raw_dir / TYPE_FILE
    unit_path = raw_dir / UNIT_FILE
    for path in (type_path, unit_path):
        if not path.is_file():
            print(f"[FAIL] raw input absent: {path}")
            return 1

    types_doc = load(type_path)
    units_doc = load(unit_path)
    windows = types_doc.get("capacities_per_production_type") or []
    units = units_doc.get("capacities_per_production_unit") or []
    if len(windows) != 1:
        print(f"[FAIL] expected one capacity window, found {len(windows)}")
        return 1
    values = windows[0].get("values") or []

    # verbatim vocabulary, in the file's own spelling, sorted for byte-stability
    verbatim = sorted({str(v["type"]) for v in values})
    if len(verbatim) != len(values):
        print(f"[FAIL] duplicate production type in {len(values)} records")
        return 1
    # What `g` is emitted AS. Ordinals, for two measured reasons: (a) a folded RTE label with an
    # underscore inside it (`hydro_pumped_storage`) is not accepted as a decision slot tail, so a
    # label set silently drops 8 of 15 fleet members while still reporting kind LP; (b) an ordinal
    # set is what the statement's own dimension is — "15 generators", with their identity recorded
    # in provenance.g.members so nothing about who they are is lost, only about how they spell.
    members = [{"position": idx + 1, "type": name} for idx, name in enumerate(verbatim)]
    fleet = [str(idx + 1) for idx in range(len(verbatim))]

    unit_types = sorted({str(u["values"][0]["type"]) for u in units if u.get("values")})
    eics = sorted({str(u["production_unit"]["code_eic"]) for u in units})
    producers = sorted({str(u["production_unit"]["code_eic_producteur"]) for u in units})
    dates = sorted({str(v["start_date"]) for u in units if u.get("values") for v in u["values"]})
    stamps = sorted({str(v["updated_date"]) for v in values}
                    | {str(v["updated_date"]) for u in units if u.get("values") for v in u["values"]})

    # every emitted value must be traceable: the ordinal set is a bijection of the raw records
    if len(eics) != len(units):
        print(f"[FAIL] code_eic is not unique across {len(units)} unit records")
        return 1
    if len(fleet) != len(members) or any(m["type"] not in verbatim for m in members):
        print("[FAIL] emitted value has no raw record")
        return 1

    sha_t, size_t = digest(type_path)
    sha_u, size_u = digest(unit_path)

    doc = {
        "schema": SCHEMA,
        "purpose": ("indexSets for U3VE.Problem.compileProblem — the cardinality ADR-016 §6.1 "
                    "says the atlas does not carry. Only what a raw record states is emitted."),
        "source": {
            "generator": "tools/build-index-sets.py",
            "raw_dir": str(raw_dir),
            "retrieved_at": stamps[-1],
            "retrieved_at_field": "max(updated_date) over both files, as declared by the data",
            "retrieved_at_note": ("not the wall clock: two runs over identical inputs must "
                                  "produce identical bytes"),
            "files": [
                {"name": TYPE_FILE, "sha256": sha_t, "bytes": size_t,
                 "records": len(windows), "value_records": len(values),
                 "window": {"start_date": windows[0].get("start_date"),
                            "end_date": windows[0].get("end_date")}},
                {"name": UNIT_FILE, "sha256": sha_u, "bytes": size_u,
                 "records": len(units), "value_records": len(units),
                 "distinct_code_eic": len(eics), "distinct_producer": len(producers),
                 "distinct_value_start_date": len(dates)},
            ],
        },
        "sets": {"g": fleet},
        "provenance": {
            "g": {
                "file": TYPE_FILE,
                "field": "capacities_per_production_type[0].values[*].type",
                "records": len(verbatim),
                "values_are": ("ordinal positions 1..N over the sorted production-type vocabulary. "
                               "The raw file states the fleet CARDINALITY; the identity of each "
                               "position is in `members`, so nothing is invented and nothing lost."),
                "members": members,
                "why_not_the_type_strings": (
                    "measured against the compiler. Verbatim RTE labels (`NUCLEAR`): the rows expand "
                    "to 61/61 read but no decision slot is harvested — familyKey lower-cases before "
                    "comparing (problem.js:2198), so `NUCLEAR` never equals the folded segment "
                    "`nuclear`, and the statement is refused `decision-unbound`. Folded labels "
                    "(`nuclear`): kind comes back `LP` with only 7 of 15 members as slots, because "
                    "isSlotOf accepts a single `[A-Za-z0-9]+` tail (problem.js:1930) while "
                    "`hydro_pumped_storage` has three segments — a 15-fleet LP with 7 columns, the "
                    "wrong dimension wearing the right label. Ordinals give 15 slots, 61/61 rows."),
                "not_from": ("the per-unit file: 179 units exceed the compiler's MAX_INDEX = 64, "
                             "which `v.slice(0, MAX_INDEX)` (problem.js:2078) truncates silently, so "
                             "a unit-level fleet would arrive as a 64-generator LP nobody wrote. The "
                             "count is reported under `cardinality` instead and no EIC list is set."),
            },
        },
        "cardinality": {
            "production_types_total": len(verbatim),
            "production_units_total": len(units),
            "producers_total": len(producers),
            "unit_types_total": len(unit_types),
            "note": ("counts the raw files state but this fixture does NOT emit as an enumerable "
                     "set; see provenance.g.not_from and refused.i"),
        },
        "coverage_check": {
            "unit_types_without_capacity_row": sorted(set(unit_types) - set(verbatim)),
            "capacity_types_without_unit_row": sorted(set(verbatim) - set(unit_types)),
            "note": (f"the two files do not share one vocabulary: "
                     f"{len(set(verbatim) - set(unit_types))} types have a capacity row but no unit "
                     f"in the sample, {len(set(unit_types) - set(verbatim))} have a unit row but no "
                     f"capacity row. Recorded rather than reconciled — no value here is completed "
                     f"from the other file."),
        },
        "refused": {k: REFUSED[k] for k in sorted(REFUSED)},
    }

    text = json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8")
    shown = str(out)
    try:
        shown = str(out.relative_to(ROOT))
    except ValueError:
        pass  # the gate builds into a temp dir; print the absolute name then
    print(f"wrote {shown}  {len(text)} bytes  "
          f"sets g={len(fleet)}  refused {len(doc['refused'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
