# UOEE — Universal Ontology Engineering Environment

Инженерная среда для онтологий: импорт чужих моделей, понимание, извлечение модуля с
доказанной сохранностью, сопоставление, композиция, валидация, экспорт и передача.

- Язык продукта — русский (`ru` по умолчанию), идентификаторы кода — английские.
- Backend: FastAPI + SQLAlchemy + rdflib/owlrl/pySHACL.
- Frontend: SPA без сборки (ES-модули), 15 экранов, реестр UI из 245 элементов.

## Библиотека реальных онтологий

Продукт приходит с каталогом публичных онтологий и отдельным модулем, который ставит
их в конструктор тем же конвейером §7, что и ручной импорт. Каталог:
`ontology-pack/catalog.json` (25 пакетов), файлы поставки — `ontology-pack/data/`.

| Уровень | Что внутри | Как попадает |
|---|---|---|
| `seed` (20) | PROV-O, ORG, SKOS, SKOS-XL, FOAF, DCAT 2, SOSA, SSN, OWL-Time, WGS84, GIST, BFO 2020, IAO, SAREF, SAREF4BLDG, schema.org, GeoNames, QUDT Units, QUDT Quantity Kinds, Palantir-style Ontology Shape | уже в поставке, ставится офлайн |
| `extended` (5) | OBI, ENVO, DOID, GO, ChEBI | `tools/ontology_pack.py fetch --id obi` |

```bash
python3 tools/ontology_pack.py list                 # каталог
python3 tools/ontology_pack.py check                # гейт: sha256 + разбор RDF
python3 tools/ontology_pack.py install --tier seed   # 20 моделей в «Библиотеку онтологий»
```

В интерфейсе — экран «Библиотека онтологий»: таблица пакетов с доменом, лицензией,
размером и состоянием, кнопки «Установить», «Скачать», «Установить всю поставку» и
«Открыть граф». API: `GET /api/v1/ontology-packs`, `GET /api/v1/ontology-packs/{id}`,
`POST /api/v1/ontology-packs/{id}/install`, `POST /api/v1/ontology-packs/{id}/fetch`,
`POST /api/v1/ontology-packs/install?tier=seed`.

Установка идёт в отдельный workspace `ws-ontology-library`, поэтому онтологии не
смешиваются с рабочими моделями: они видны в каталоге, открываются в конструкторе,
получают ревизию, провенанс и полный loss-report. Учёт установленного ведётся по
sha256 источника, так что переименование модели ничего не ломает.

Palantir Foundry не публикует свою онтологию в OWL, поэтому модуль
`palantir-ontology-shape` — эталонная схема примитивов (Object Type, Property,
Link Type, Action Type, Interface) по публичной документации: на неё удобно
сопоставлять клиентские онтологии enterprise-класса.

## Быстрый старт

```bash
pip install -r requirements.txt
python3 -m uvicorn backend.api.app:app --app-dir . --port 8000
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

## Atlas 2.0 — портативная редакция

`uoee/atlas/` — статическая среда онтологического инжиниринга: один файл
`dist/uoee-atlas.html` (2,4 МБ), 20 публичных онтологий (9 287 терминов),
граф, паспорт, валидация по 13 правилам, дифф и шесть форматов экспорта.
Работает из `file://` без сети. Серверная редакция (эта папка) остаётся для
многопользовательских сценариев и задач L8/L9.

```bash
cd atlas
python3 tools/distill_library.py && python3 tools/build_atlas.py
bash ci/gates.sh          # L0–L7, отчёт ci/gates-*.json
```
