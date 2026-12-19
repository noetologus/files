# RESEARCH_V15 — литературная и инженерная карта

Цель: не «добавить модных слов», а выбрать проверяемые детерминированные методы, которые можно реализовать в браузере без сборки и без внешних сервисов. Ниже — карта источников, выводы и то, как каждый вывод отображён в коде v15.

## 1. Структурный анализ уравнений и DAE

### Источники

- Modelica Association, *Modelica Language Specification 3.6* — раздел о структурном анализе, балансировке и инициализации: <https://specification.modelica.org/maint/3.6/>
- P. Pantelides, *The consistent initialization of differential-algebraic systems*, SIAM J. Sci. Stat. Comput., 1988: <https://doi.org/10.1137/0909014>
- A. Dulmage, N. Mendelsohn, *Coverings of bipartite graphs*, Canadian J. Math., 1958: <https://doi.org/10.4153/CJM-1958-052-0>
- R. Tarjan, *Depth-first search and linear graph algorithms*, SIAM J. Comput., 1972: <https://doi.org/10.1137/0201010>
- OpenModelica — практическая реализация структурного анализа и BLT: <https://openmodelica.org/>
- Modelica Association / FMI — контракт обмена моделями: <https://fmi-standard.org/>

### Выводы

1. **Индексация и структурный анализ — разные вещи.** Dulmage–Mendelsohn отвечает на вопрос «какие переменные могут быть определены», но не решает DAE с индексом > 0. v15 реализует DM и Tarjan/BLT, но **не заявляет** полный Pantelides/index reduction.
2. **Свободная переменная — это несопоставленная вершина**, а не весь underdetermined-блок. v14 смешивал эти понятия; v15 вводит `freeVariables` и `reachable`.
3. **Surplus — свойство overdetermined-блока**, а не сумма по всем блокам. Иначе overdetermined-система выглядит determined.
4. **Порядок вычислений** должен следовать SCC/BLT; v15 отдаёт блоки в отчёте, но оставляет solver v14 для совместимости.

## 2. Идентифицируемость и оценка параметров

### Источники

- A. Raue et al., *Structural and practical identifiability analysis of partially observed dynamical models by exploiting the profile likelihood*, Bioinformatics, 2009: <https://doi.org/10.1093/bioinformatics/btp358>
- A. F. Villaverde, J. R. Banga, *Reverse engineering and identification in systems biology: strategies, perspectives and challenges*, J. R. Soc. Interface, 2014: <https://doi.org/10.1098/rsif.2013.0568>
- LAPACK — эталонная библиотека плотной линейной алгебры: <https://www.netlib.org/lapack/>
- Eigen — компактная C++ линейная алгебра: <https://eigen.tuxfamily.org/>
- CasADi — алгоритмическое дифференцирование и NLP: <https://web.casadi.org/>

### Выводы

1. **Структурная квадратность ≠ численная идентифицируемость.** v14 уже проверял rank через SVD; v15 добавляет отдельный `SynthLinalg` (LU/QR/rank/nullspace) и тесты на коллинеарность.
2. **Локальный rank — necessary, not sufficient.** Профильное правдоподобие и доверительные интервалы — следующий шаг (v16), не v15. v15 честно пишет `partially-identifiable` и `unidentifiable`.
3. **Sensitivity — ranking, не доказательство.** `parameters_ranked` полезен для «что измерить первым», но не заменяет profile likelihood.
4. **Exact rational path** нужен для маленьких систем, где важно доказать inconsistent/singular без плавающей ошибки.

## 3. Обнаружение уравнений

### Источники

- S. Brunton, J. Proctor, J. N. Kutz, *Discovering governing equations from data by sparse identification of nonlinear dynamical systems*, PNAS, 2016: <https://doi.org/10.1073/pnas.1517384113>
- M. Cranmer, *PySR: High-Performance Symbolic Regression in Python and Julia*, 2023: <https://arxiv.org/abs/2305.01582>
- J. Bongard, H. Lipson, *Automated reverse engineering of nonlinear dynamical systems*, PNAS, 2007: <https://doi.org/10.1073/pnas.0609476104>

### Выводы

1. **Sparse regression** — разумный первый шаг: фиксированный словарь, линейная комбинация, явная сложность.
2. **Случайный поиск и эволюция** (PySR) мощнее, но недетерминированы и тяжелы для браузера; v15 использует детерминированный forward selection + multi-start + BIC.
3. **Кандидат не применяется автоматически.** Discovery возвращает `note: candidate only`; это принципиально: уравнение из данных — гипотеза, а не факт.
4. **BIC важнее RMSE**: без штрафа за сложность побеждает переобучение (x³/exp вместо sin/cos).

## 4. Единицы, размерности, онтологии

### Источники

- UCUM — Unified Code for Units of Measure: <https://ucum.org/ucum>
- QUDT — Quantities, Units, Dimensions and Data Types: <https://qudt.org/>
- EMMO — European Materials Modelling Ontology: <https://emmo-repo.github.io/>
- Modelica units: <https://specification.modelica.org/maint/3.6/>

### Выводы

1. **Единица — часть модели, а не подпись.** v15 проверяет уравнения и dataset/symbol joins.
2. **Эмпирические коэффициенты** (`price = basePrice + 28*...`) не dimensionless; жёсткая проверка даёт ложные ошибки. v15: literal наследует единицу, target без единицы → `skipped`.
3. **Две явно единичные несовместимые стороны** — ошибка; это сохраняет полезность проверки.
4. **UCUM/QUDT** — следующий шаг для словаря; v15 использует компактный встроенный набор.

## 5. Численные и оптимизационные движки

### Источники

- SUNDIALS / IDA — DAE/ODE решатели: <https://computing.llnl.gov/projects/sundials>
- HiGHS — LP/QP/MIP: <https://highs.dev/>
- Z3 — SMT-решатель: <https://github.com/Z3Prover/z3>
- Boost.Interval — интервальная арифметика: <https://www.boost.org/doc/libs/release/libs/numeric/interval/doc/interval.htm>
- IEEE 754 — детерминизм плавающей точки: <https://standards.ieee.org/ieee/754/6210/>

### Выводы

1. **Двухфазный simplex** — минимальный проверяемый LP-движок; v15 реализует его с защитой от cycling на нулевой reduced cost.
2. **Projected gradient** для box-QP — простой и детерминированный; не замена HiGHS, но достаточный для UI-экспериментов.
3. **RK4/Dormand–Prince** — стандартные ODE-схемы; v15 не скрывает `rejected` и `steps`.
4. **SMT/interval** не включены: они требуют более тяжёлого контракта; зафиксированы в v16+.
5. **Exact rational** — не CAS; только линейная алгебра над Q.

## 6. Детерминизм и воспроизводимость

- Нет `Math.random`, нет сети, нет `eval`/`new Function` в новых модулях.
- Все итерации имеют фиксированные лимиты; порядок сортировок задан явно.
- `kernel-check` сравнивает два JSON-отчёта байт-в-байт.
- `package.py` пишет sha256 каждого модуля и артефакта.
- Ограничение: IEEE 754 не ассоциативен; v15 не обещает бит-в-бит совпадение между разными JS-движками, только детерминизм в одном рантайме.

## 7. Что выбрано и что отложено

| Решение | Почему | Статус |
|---|---|---|
| DM + Hopcroft–Karp + Tarjan | проверяемо, быстро, без данных | v15 |
| `freeVariables` отдельно от `reachable` | убирает ложные утверждения | v15 |
| Unit literal inference | убирает ложные красные статусы | v15 |
| Exact rational | доказуемость малых систем | v15 |
| LP/QP | управление и границы | v15 |
| RK4/DP5 | динамика | v15 |
| Multi-start discovery + BIC | детерминированный кандидат | v15 |
| Pantelides/index reduction | сложно и требует дифференцирования | v16 |
| Profile likelihood | требует оптимизации и данных | v16 |
| SMT/interval | тяжёлый контракт | v16+ |
| FMI/Modelica export | отдельный формат | v16+ |

## 8. Границы утверждений

v15 не является «самым мощным синтезатором в мире» в смысле полного CAS/Modelica. Он является **самым мощным из проверенных в этом репозитории слоёв**, потому что:

- каждый слой имеет тест и явный контракт;
- каждый отказ называет причину;
- ни один кандидат не применяется без действия пользователя;
- поставка самодостаточна и проверяется `package.py --check`.

Это инженерное утверждение, а не маркетинговое.
