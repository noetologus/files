# UOEE — Universal Ontology Engineering Environment

Инженерная среда для онтологий: импорт чужих моделей, понимание, извлечение модуля с
доказанной сохранностью, сопоставление, композиция, валидация, экспорт и передача.

- Язык продукта — русский (`ru` по умолчанию), идентификаторы кода — английские.
- Backend: FastAPI + SQLAlchemy + rdflib/owlrl/pySHACL.
- Frontend: SPA без сборки (ES-модули), 14 экранов, реестр UI из 191 элемента.

## Быстрый старт

```bash
pip install -r requirements.txt
python3 -m uvicorn backend.api.main:app --app-dir . --port 8000
# открыть http://localhost:8000/
```

Демо-данные и полный прогон гейтов:

```bash
python3 -m backend.tools.seed_demo
bash ci/gates.sh --ms M8
```

Архив поставки (продукт + тесты + гейты) и его проверка:

```bash
make release            # release/uoee-1.0.0.zip + manifest.json внутри
make release-check      # сверка архива с деревом (гейт G12)
```

Архив детерминирован: одинаковое дерево даёт одинаковый SHA-256, поэтому гейт G12
падает, если продукт менялся после сборки. Внутри — `backend/`, `frontend/`,
`contracts/`, `docs/`, `tools/`, `tests/`, `ci/`, `Makefile`, `requirements.txt`,
`version.json`; исключены `.venv`, базы, кэши и отчёты прогонов.

Документация: `docs/SPEC.md` (полное ТЗ), `docs/dod.md` (Definition of Done),
`docs/limitations.md`, `docs/perf-baseline.md`, `docs/openapi.json`, `docs/adr/`.
