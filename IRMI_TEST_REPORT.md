# IRMI P0.1 — Test Report

**Command:** `node tests/test_irmi.js`
**Result:** 23 + 16 = 39 passed, 0 failed (2027-01-02).
**Demo:** `node tools/build-irmi-demo.js` → thermal `COMPLETED`, missing `INCONCLUSIVE`,
hosting `COMPLETED`, conflict `INCONCLUSIVE`.

## Assertions by requirement

| # | Test | Result |
|---|---|---|
| 0 | ModelSpec requires pinned version and valid ports | pass |
| 1 | °C + MW is a typed refusal | pass |
| 2 | kW → MW converts exactly | pass |
| 3 | dynamic → static declares information loss | pass |
| 4 | UNKNOWN parameter is not zero | pass |
| 5 | PROB + FUZZY is not merged into one score | pass |
| 6 | empty scope intersection is OUT_OF_SCOPE | pass |
| 7 | no adapter is NO_PATH | pass |
| 8 | failing adapter is BLOCKED | pass |
| 9 | missing required parameter is MISSING_PARAM | pass |
| 10 | unconfirmed causation forbids intervention | pass |
| 11 | conflicting models are both retained | pass |
| 12 | changed model version changes BuildPlan hash | pass |
| 13 | changed inputs change inputs hash | pass |
| 14 | incompatible time steps are TEMPORAL_MISMATCH | pass |
| 15 | deterministic rerun reproduces results | pass |
| 16 | empty build without edges is valid L0 | pass |
| Lens | prose inference not promoted to OBSERVED | pass |
| A | thermal + degradation composition | pass |
| B | missing capacity not zero-substituted | pass |
| C | hosting capacity OBJECTIVE + CONSTRAINT composition | pass |
| D | conflicting explanations remain unresolved | pass |

## Gate integration

`bash tools/gates.sh --fast` includes `[PASS] irmi · IRMI TESTS PASSED · 23 passed, 0 failed` and `[PASS] irmi-reality · IRMI REALITY TESTS PASSED · 16 passed, 0 failed`
and the existing `ftp`, `poee`, solver and packaging gates. The IRMI test file is standalone
and has no network, clock, storage or browser dependency.

## Honest coverage limits

- The runner is a small reference implementation (7 model implementations), not a full U3VE
  numerical backend.
- `FUNC_REF` adapters are contract-valid but deliberately not executed in P0.1.
- The model registry is a reference set; it is not an Atlas-scale catalogue.
- No browser E2E test for `irmi.html` was added; the page is read-only and its data is checked
  by `data/irmi/demo.json` and the static gates.


## P0.2 coverage

`node tests/test_irmi_reality.js` (16 checks):

1. eight dimensions + two transversals;
2. computed (non-constant) signature level;
3. legal sign 0 and unsigned loops;
4. validator detects missing carrier/unit;
5. DDD detects a balancing loop and a threshold;
6. 27 patterns / 70 theories alignment;
7. H2 blocks causal theory without intervention;
8. status ladder advances only with confirmations;
9. prioritized questions and dimension gaps;
10. mathgen association/negation bridge;
11. PFSAE placeholders are skipped;
12. TZ fragment keeps unknown and does not substitute zero;
13. actual Atlas `math.items`/`titles`, evidence and regulatory fields;
14. counterfactual dimension audit is a sensitivity test, not evidence;
15. PES ranks reality questions by deterministic value/cost;
16. batch Atlas audit reports 2 274-node coverage and empty dimensions.

## P0.3 coverage

`node tests/test_ports_category.js` (13 checks):

1. `OUT -> OUT` is refused;
2. different semantic domains are refused;
3. units are checked dimensionally; unknown units fail closed;
4. a bus cannot connect to a bus;
5. a cycle without feedback is blocked;
6. a `ONE` input refuses a second source;
7. a portfolio `CAUSES` relation becomes a typed `CAUSE` connection;
8. free-category identity/closure/associativity;
9. missing morphism image gives `PARTIAL_FUNCTOR`;
10. complete identity functor gives `FUNCTOR`;
11. naturality failure is reported;
12. pushout is a candidate and records unit conflicts;
13. monoid checks only declared interface equations.

`irmi.html` and `problem.html` were exercised in a real browser: the demo
portfolio renders 10 components / 5 typed connections / 0 unresolved, the
category tab renders `objects 10`, `morphisms 4`, `laws OK` and
`PARTIAL_FUNCTOR` with `object map 10/10`, `morphism map 0/4`.
