# Entity policy in v29 — the participant, the qualifier and the name

The entity stage answers one question: **which things does the document talk
about?** v28.3 answered it with a list of lexical classes (measure, process,
medium, metadata) and a demotion pass. v29 keeps the classes but moves the
decision to the shape of the sentence: a dependent in the genitive is the
object, a complement after a preposition is a qualifier, and a measure is an
object only when nothing else is named.

Code: `s2m_atlas/s2m/s07_quant.py` (`ensure_participants`, `_entity_noun`,
`_lemmas`, `demote_secondary`, `_table_entities`), `s2m_atlas/s2m/lemmas.py`
(lemma, OCR repair), `s2m_atlas/s2m/s02_morph.py` (`lemma_noun`),
`s2m_atlas/s2m/entity_policy.py` (classes and lexicon loading). The lexicon
data lives in `fixtures/*.json`; the noun dictionary is
`s2m_atlas/s2m/lemmas.json` (208 lemmas, `s2m.lemmas/1.0`). The morphology port
for callers outside the domain is `s2m_atlas/adapters/morph.py`
(`lemma`, `is_known`, `is_abbreviation`).

## 1. The name: a lemma, not a stem

1. **Every name is a lemma.** `lemma_noun` truncates a final vowel, so one
   object printed two names (`труба` in one sentence, `труб` in another).
   `s2m.lemmas.lemma` maps the truncation back through the dictionary; an
   unknown word keeps its form, because a guess is worse than a stem.
2. **An abbreviation is never lemmatised.** `ГЭС` stays `ГЭС`: lowercasing a
   name makes two different names compare equal.
3. **A hyphenated compound is headed on the right.** `Дизель-генератор` is a
   `генератор`; the whole string is not a name the corpus uses.
4. **A damaged word is repaired only when the repair is unique.**
   `Расх??д` has exactly one dictionary candidate (`расход`), so it is restored;
   an ambiguous damage stays damaged and the pipeline keeps skipping it instead
   of inventing a name (`lemmas.repair_text`).

## 2. The participant: subject, dependent, complement

5. **The opening segment names the object.** A dependent in the genitive is
   that object (`расход воды` → water, `влажность воздуха` → air, `давление
   газа` → gas). A medium word is a legitimate genitive dependent; only the
   prepositional branch refuses it.
6. **A prepositional complement is a qualifier.** `давление в контуре` is about
   the circuit, and `при токе 0.5 А` is a condition of the voltage, not a second
   object. This holds for measures too: a measure after a preposition is not a
   participant.
7. **A measure is an object only when nothing else is named.** `Температура
   160 °C` keeps the temperature; `Стоимость доставки 1200 руб.` keeps the
   delivery. Two measures with no thing beside them are both participants
   (`Частота 50 Гц, напряжение 220 В`).
8. **An assignment is not a relation.** `составляет 2.5 %` gives a value to the
   measure; only `=`, `равен`, `пропорционален`, `состоит` name a relation that
   keeps the measure as the subject of an equation.
9. **Metadata is never a participant.** `без указания значения` names no
   object, whether or not the document carries a number.
10. **A bilingual pair names one object twice.** `Масса weight изделия` keeps
    both `масса` and `weight`; the Latin twin is the second name of the same
    measure, not a qualifier.
11. **A unit is not an object.** `6 bar` names a unit, so `bar` never becomes an
    entity.

## 3. The table

12. **A header names the objects when it can head an instance.** `Насос |
    Подача` is about the pump. A category header (`Изделие`, `Агрегат`,
    `Оборудование`) and a temporal header (`Месяц`) name no object, so the row
    labels are the objects; a transposed table (`Насос | Подача | 40 м3/ч`)
    labels the object in column 0.

## 4. Measured effect

Corpus: 450 authored texts, 18 strata (the 17th is English `en_basic`, 25
documents, `tools/corpus/strata_e.py`; the 18th is Dutch `nl_basic`, 25
documents, `tools/corpus/strata_n.py`). The 28.x and v29 columns below are the
historical 400-document runs; v29.5 is the current 450-document run. Harness:
`python3 -m s2m_atlas.eval.measured --write artifacts/corpus/measurement.json`.
The per-document policy delta is `artifacts/corpus/policy_delta.json`
(`python3 tools/policy-delta.py diff <base> <head>`), which joins documents by
ID instead of subtracting two totals.

| metric | 28.4.0 (`58c6acb7708c5b01ec5007f7`) | 28.5.0 (`f2cfbbb2bee223489115d3c9`) | v29 (`492e6e9f113512d4b738214b`) | v29.2, 425 docs (`2277fb0f6c91d445a3c63395`) |
|---|---|---|---|
| entity F1 | 0.856859 | 0.895553 | 0.918473 | **0.919887** |
| entity precision | 0.810150 | 0.878296 | 0.898990 | **0.912150** |
| entity recall | 0.909283 | 0.913502 | 0.938819 | **0.927757** |
| entity tp / fp / fn | 431 / 101 / 43 | 433 / 60 / 41 | 445 / 50 / 29 | **488 / 47 / 38** |
| quantity F1 | 0.938819 | 0.938819 | 0.938819 | **0.929376** |
| conflict F1 | 1.000000 | 1.000000 | 1.000000 | **1.000000** |
| attribute accuracy | 0.964045 | 0.964045 | 0.964045 | **0.964758** |
| documents with a miss | 118 | 93 | 83 | **92 / 425** |

The 28.x and v29 columns are measured on the 400 Russian documents; the v29.2
column includes the 25 English documents, so it is not directly comparable with
them. The `policy_delta` join over the 400 shared IDs reports **45 documents
fixed, 2 broken** and 160 with equal counts but a different name set.

## 5. The regressions, stated plainly

`G-380` (`corrupted`, `Расх??д воды 12 л/мин.`) expects both `расход` and
`вода`. The repaired text now yields only `вода`, because a measure with a
genitive dependent is a qualifier — the rule that fixed five other documents
(`давление газа`, `влажность воздуха`, `расход газа`, `объём газа`, `нагрузка
на ось`). The ground truth of that one document contradicts the policy, so the
policy was kept and the conflict is recorded here instead of being patched with
a document-specific exception.

`G-394` (`corrupted`, `Частота 50 Гц, напряжение ?00 В.`) expects `частота` and
`напряжение`. The second segment carries a damaged number; the owner rule (a
subject is a qualifier only when the noun it yields is not its first noun)
keeps the segment's own name, yet the document still loses `напряжение` when
the first segment is present. This is the second broken document in
`policy_delta` (45 fixed, 2 broken, 160 changed, 193 unchanged), and it is not
patched with a per-document exception either.

## 6. What this does not do

- The tail of errors is still long: 44 false positives and 33 false negatives
  over 450 documents (`measurement.json`, run `439a717330c3adbe1d8f6ca0`). No
  single rule closes ten of them.
- The Russian genitive chain deeper than one noun (`доля потерь склада`) is
  resolved by the last dependent, not by a parse tree.
- English has a closed noun/adjective list (`EN_NOUNS`, `EN_ADJ`), regular
  plural lemmas and temporal months, but no full paradigm: `of`-ownership, a
  second value in one sentence taking the first subject's attribute, `per`
  units and the `boiler/coolant/system` shape still fail (see
  `ROADMAP_V29.md` §16.7).
- The medium and event lexicons stay narrow (8 and 5 words) because widening
  them needs a ground-truth change (K6), not a code change.
