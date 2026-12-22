# Entity extraction in v28.3 — participants, not words

The entity stage answers one question: **which things does the sentence talk
about?** Before v28.3 it answered "which nouns are in the sentence", which put a
measurement word (`ток`, `допуск`, `вращение`) and a table row label into the
entity list and missed the object the measurement was about.

Code: `s2m_atlas/s2m/s07_quant.py`, functions `ensure_participants`,
`_entity_noun`, `_lemmas`, `_noun_like`, `_table_entity`. Vocabulary that is not
domain data (case endings, process nouns, verb classes) lives in the same module
next to the rule that uses it.

## The rules

1. **Segments.** A sentence splits at punctuation, prepositions and verbs. Each
   segment is a subject, an object or a prepositional complement.
2. **Subject.** The opening segment names the object. In a property phrase the
   dependent noun is the object (`расход воды` → water); with only a process
   noun beside it, the property itself is the object (`частота вращения` →
   frequency). A generic word (`значение`, `величина`) is never the object.
3. **Process nouns are not participants.** `вращение`, `испытание`,
   `обслуживание`, `доставка` name an activity, not a thing.
4. **Verb objects.** The object of a transfer verb (`перекачивает`,
   `фильтрует`, `везёт`, `pumps`, `filters`) is a participant. The object of any
   other verb measures the subject (`кран поднимает груз`) and is deferred.
5. **Monitoring verbs.** `контролирует`, `измеряет`, `регистрирует` name the
   property they watch, so that property is a participant.
6. **Prepositional complements** are participants unless they are properties and
   the document already named something else.
7. **A property is an entity only when nothing else is.** The first measured
   property of a fragment may become the entity, because a repeated measurement
   of one property is what a conflict needs; a later property describes the
   object already named.
8. **Tables.** The object column is the header when it is a concrete noun
   (`Насос | Подача` → насос), the row label when the header names a category
   (`Изделие | Масса` → the first row value) and the measured property column
   when the header is temporal (`Месяц | Выручка` → выручка).
9. **Morphology repairs.** The table reads genitive `вала` and `котла` as a
   feminine past tense, `водой` as an adjective, `контуре` as an adverb and
   every English noun as `other`. Each case is restored from its context (the
   previous token), never from a word list.
10. **Numbers.** A number after a lone noun is an ordinal only when it is not a
    value (`Насос 1` yes, `Напряжение 220 В` no) and not a hyphenated label
    (`КВ-1`, `ДТ-1`).
11. **One object per document.** A sentence may name a place, a source or a
    second property beside the object it measures. Those are *qualifiers*: they
    stay in the document as context but do not enter the entity list, unless
    nothing else is named. See the convention below.
12. **An ordinal is an object.** `путь:1` and `путь:2` are two objects, and a
    numbered instance is never a qualifier of the plain noun.

## Measured effect

Corpus: 400 authored texts, 17 strata. Harness:
`python3 -m s2m_atlas.eval.measured --write artifacts/corpus/measurement.json`.

| metric | v28.1 (fourth pass) | v28.3 (fifth pass) | v28.3 + convention |
|---|---|---|---|
| entity F1 | 0.6707 | 0.7387 | **0.8299** |
| entity precision / recall | 0.6416 / 0.7025 | 0.6912 / 0.7932 | 0.7772 / **0.8903** |
| quantity F1 | 0.9349 | 0.9388 | **0.9388** |
| conflict F1 | 0.9804 | 1.0000 | **1.0000** |
| attribute accuracy | 0.8562 | 0.9640 | **0.9640** |
| documents with at least one miss | 221 | 187 | **135** |
| frontier, exact / at-least | 0.9450 / 0.9900 | 0.9450 / 0.9900 | 0.9450 / 0.9900 |

Run `bcdc8cd6ab6fa22643c79180`, stored in `artifacts/corpus/measurement.json`.

Two conflict defects were found while measuring and are fixed:

- a table row states its columns in parallel, so `Норма | Факт` is two
  assertions, while two data rows are two objects;
- a bare year in a header (`2024 | 2025`) is a time slice, so the row is a
  series, not a contradiction.

## The v29 decision: one object per document

The v28.3 numbers were held back by one unresolved question: the corpus does not
count a location or a source noun as a participant (`на складе`, `в паспорте`,
`из отчёта`), while the pipeline did. The v29 decision answers it and applies it
to every qualifier, not just to places:

1. **A measured object is the only participant a document needs.** The subject
   of a measurement sentence names it; a dependent noun in the subject phrase
   (`расход воды` → water) is that object.
2. **A qualifier stays context.** A place (`на складе`), a source (`в
   паспорте`), a second property of the same object, a process noun beside a
   named thing and a bilingual gloss of an already named object are qualifiers.
   They remain in the document as attributes and relations; they are not
   entities.
3. **The exception is emptiness.** When no measured thing is named, the first
   property is the object: `Температура вулканизации 160 °C` keeps
   `вулканизация`, because the phrase says what is hot; `Температура 160 °C`
   keeps `температура`, because nothing else is named. A property that carries
   two distinct values in one document keeps its identity, because that pair is
   exactly what a conflict needs.
4. **A transfer names its destination.** `перекачивает в резервуар`,
   `доставляет на склад` and `pumps into the tank` make the destination a
   participant: the sentence is about where the thing goes.
5. **A relation names its participants.** `Расстояние между пунктами` keeps the
   points when the gap is what is measured; `Зависимость между модулями` keeps
   the modules only as qualifiers of the dependence.
6. **An ordinal is an object.** `скорость:1` and `скорость:2` are two objects,
   and the symbolic ladder needs them: without the numbered instances the
   equations `v1 = 60`, `x + y = 200` never form.
7. **A table row label is an object.** The table measures its rows, so the row
   label is what the numbers are about; a column label is a property, not a
   thing.

The rule is mechanical: `s07_quant.py::demote_secondary` runs after the entity
stage, keeps every primary object, keeps every ordinal instance, keeps every
property that carries two values, and removes the rest. No word list of places
and no document-specific exception is involved — the convention is one rule
about what a document measures.

## What this does not do

The v28 target for entity F1 was **0.80**; the convention reaches **0.8299**, and
recall rises from 0.7932 to 0.8903. Precision stays at **0.7772**, below the
0.80 mark, and the remaining false positives are known:

- a property that is the subject of a measurement (`Температура вулканизации`)
  stays an entity, because the subject is a participant by construction; the
  corpus expects only the dependent noun;
- a single letter that also occurs as a name (`в`, `с`) becomes an object when
  it stands alone;
- a graph vertex named once per edge (`узел 3`) counts as an object even when
  the corpus expects only the network;
- a mixed-language pair with no bracket (`pump насос`) adds two objects where
  the corpus expects one.

Each of those is a different defect with a different fix, and each one is
measurable: `artifacts/corpus/measurement.json` carries the per-stratum rows, and
the diagnostic script prints the false positives with their document IDs. The
honest statement is that the convention is decided and implemented; precision
0.80 needs the four defects above, not another exception list.
