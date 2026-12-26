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

Документация: `docs/architecture.md`, `docs/api.md`, `docs/limitations.md`,
`docs/dod.md`, `docs/adr/`.
