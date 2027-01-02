# IRMI P0.2 — Unresolved Report

This file records what is **not** implemented, rather than describing it as done.

| ID | Area | Status | Consequence |
|---|---|---|---|
| U-01 | Full U3VE Runner adapter | Not implemented | `runner.js` is a deterministic reference executor; it does not call `SolverCore`/`runAsync` yet. |
| U-02 | Full Atlas retrieval API | Not implemented | Lens accepts a bounded array of Atlas records; it does not crawl the live 61k atlas. |
| U-03 | PES minimum sufficient basis | P0.2 scaffold | `pes.minimumBasis` is greedy set-cover; it is not a proof of a unique basis. Theory-unlock priors and counterfactual sensitivity exist, but full `J(B)` remains open. |
| U-04 | Active Discovery | P0.2 ranking | `pes.activeDiscovery` now also accepts formal question priority; there is still no Bayesian value-of-information or closed experiment loop. |
| U-05 | U3VE Runner binding | Closed in P0.2 (optional) | `linker.compile(..., {formal})` writes `reality_hash`/`signature_hash`/`alignment_hash`/`questions_hash` into `BuildPlan.formal`; `RunRecord.formal` carries them. The runner still does not translate them into SolverCore. |
| U-06 | Bounded Atlas crawler | Batch audit only | `tools/build-irmi-atlas-audit.js` audits the shipped 2 274-node slice into `data/irmi/atlas-audit.json`; no bounded reader of the live 61k-node Atlas. |
| U-07 | Full 70-theory review | Registry imported as data | The 70 theories are aligned computationally, but domain experts have not audited each passport for the enterprise context. |
| U-16 | ModelSpec editing UI | Not implemented | `irmi.html` is read-only demo; registry is data. |
| U-17 | `FUNC_REF` adapter execution | Refused by design | Only checked `EXPR` adapters execute; a function registry is future work. |
| U-18 | Adapter chain scope algebra | Partial | BFS over adapter descriptors exists; scope is checked per direct port pair, not per chain composition. |
| U-19 | Full conflict evidence workflow | Partial | Runner retains both health predictions and emits `RESOLVE_CONFLICT`; no experiment recommendation UI. |
| U-20 | Complete ModelSpec catalogue | Reference subset | 7 model specs and 4 adapters; not the full UFKB/MathStructures catalogue. |
| U-21 | Cryptographic SHA-256 | Not implemented | Hash is deterministic FNV-64 for offline browser use; the contract says `fnv64:`. |
| U-22 | Full `EXPLAIN` path validation | Partial | `EXPLAIN` intent is accepted when the graph is coherent; no dedicated mechanism-path proof. |
| U-23 | Browser E2E for `irmi.html` | Not added | Static page and data are gated; Playwright scenario is future work. |
| U-24 | Persistent run store | Not implemented | RunRecord is exported to `out/irmi/*.json`; no database. |
| U-25 | Causal model registry | Guard only | `guarantees.js` refuses unconfirmed intervention but does not identify causal models. |
| U-26 | `MISSING_PARAM` values from calibrated datasets | Not implemented | Missing values must be supplied by a human/context; no calibration import into IRMI yet. |

## P0.2 additions confirmed

- Actual 2 274-node Atlas audit: D5 causes and D6 modality are **0 in every node**;
  D1 entities average 0.23; D2/D3 0.64; D4 0.40; D7 0.70; D8 0.48; X1 0.31; X2 0.
  These zeros are missing evidence, not measured zeros.
- Formal alignment computes 27 patterns / 70 theories from 38 features; no constant
  score or manual promotion.
- 66 prioritized questions are generated for the demo; each names the theories it
  would unlock.

## Next milestone recommendation

1. Replace the reference runner call with a thin `U3VE.SolverCore` adapter that accepts
   `BuildPlan` → bank/constraint translation, preserving `RunRecord`.
2. Add a bounded Atlas retrieval adapter to Lens (IDs, relation types, depth, max nodes).
3. Add a small “build” panel to `problem.html` that creates a BuildPlan from selected
   problems and displays unresolved entries; keep `irmi.html` as the audit view.
4. Add adapter round-trip tests for every reversible adapter and a chain-scope test.

## P0.3 additions confirmed

| ID | Тема | Статус | Комментарий |
|---|---|---|---|
| U-27 | Универсальное свойство pushout | Не доказано | Возвращается `status:CANDIDATE`, `universal:false`; конфликты интерфейса перечислены. |
| U-28 | Морфизмная часть функтора `C_P -> D_F` | Не объявлена | UI показывает `PARTIAL_FUNCTOR`; нужен сертификат каждого перехода между теориями. |
| U-29 | Естественные преобразования в UI | Только движок | `checkNaturality` реализован и протестирован; отдельная панель A/B появится в P0.4. |
| U-30 | Категориальные морфизмы для причинных связей | Запрещено автоматически | `CAUSES` отображается в порт `cause`, но не становится морфизмом без сертификата структуросохранения. |
| U-31 | Полнота портов экземпляра | Частично | Экземпляр получает 24 семантических порта; конкретные единицы/scope появляются только из паспорта или ModelSpec. |
| U-32 | Маппинг всех типов связей в порты | Частично | Поддержаны 12 типов; остальные связи не теряются в графе, но не входят в текущую сборку. |
| U-33 | Тензор как доказательство | Не допускается | Тензор — разреженная проекция; без `relation.id` ранжирование запрещено. |
| U-34 | Адаптеры для проблемных портов | Нет реестра | Проверяется только `status:TESTED/VALIDATED` + тесты; реестр проблемных адаптеров — P0.4. |
