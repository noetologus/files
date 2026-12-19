# U3VE v13 «Nexus» — исследовательская записка

## 1. Вопрос

Можно ли собрать «полную» математическую модель энергоузла из разрозненных формул,
типизированных фрагментов и онтологии, не превращая стенд в компилятор Modelica?

## 2. Что взято из литературы

### Equation-based object-oriented modeling

Modelica задаёт модель как множество уравнений над переменными, а не как последовательность
присваиваний. Это снимает проблему «в каком порядке считать»: порядок выводится из
структуры. В v13 это отражено в `assembler.js` (уравнения) и `structure.js` (паросочетание,
BLT). Nexus не реализует язык Modelica; он реализует **дисциплину уравнений** для
ограниченного набора компонентов.

### Типизированные порты

В Modelica соединяемые коннекторы имеют одинаковый тип; потоковые (`flow`) и потенциальные
(`potential`) переменные ведут себя по-разному. В v13 порт имеет `domain`, `role`, `unit`,
`quantity`; баланс шины суммирует flow-порты, а потенциалы выравниваются. Это не полная
семантика Modelica, но достаточная для электрических, тепловых и топливных шин.

### Bond graphs / port-Hamiltonian

Bond graph представляет систему как обмен мощностью: усилие × поток. Пара
`potential`/`flow` в v13 — прямой аналог: `theta`/`p` для электрики, `T`/`q` для тепла,
`price`/`f` для топлива. Баланс мощности — сумма потоков; линия — двунаправленная связь с
`p_b = -p_a`. Это даёт объяснимую структуру без введения полного bond-graph-редактора.

### Онтологии

EngMath/PhysSys/OntoCAPE/EMMO/QUDT показывают, как отделять величину, единицу, размерность
и роль. В v13 это упрощено до `quantity`, `unit`, `dim`, `role`, `provenance`. Полные
онтологии не загружаются; важно, что единица и роль — часть модели, а не комментарий.

### Qualitative physics

QPT/QSIM работают с качественными состояниями и ограничениями. Nexus не строит QSIM-дерево,
но перенимает главный принцип: **не выдавать число без условий применимости**. Отсюда
структурные диагностики, конфликты, ограничения, residual и явные ограничения v13.

## 3. Вывод

Единого именованного метода «синтез модели из разрозненных формул» нет. Есть конвейер:

1. извлечение (текст → кандидаты);
2. сборка (типизированный граф → уравнения);
3. решение (структура → DAE);
4. интерпретация (provenance, конфликты, неопределённость).

v13 реализует все четыре стадии в ограниченной предметной области. Это честнее, чем
обещать «любую модель из любого текста»: стенд показывает, где кончается его знание.

## 4. Источники (ориентиры)

- Modelica Association, *Modelica Language Specification* — equation-based models,
  connectors, flow/potential.
- Cellier & Kofman, *Continuous System Simulation* — DAE, index, Pantelides.
- Dulmage & Mendelsohn (1958); Pothen & Fan (1990) — bipartite matching / DM decomposition.
- Tarjan (1972) — SCC; BLT ordering in equation-based solvers.
- EngMath (Gruber), PhysSys (Borst), OntoCAPE (Marquardt et al.), EMMO, QUDT — quantity,
  unit, dimension, ontology patterns.
- Forbus, *Qualitative Process Theory*; Kuipers, *Qualitative Simulation* — qualitative
  states and constraints.
- Modelica Buildings Library / OpenIPSL — examples of domain component libraries (not
  bundled here).
