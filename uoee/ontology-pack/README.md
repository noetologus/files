# Библиотека онтологий (`ontology-pack`)

Подключаемый модуль: каталог реальных публичных онтологий плюс загрузчик, который
ставит их в UOEE тем же конвейером §7, что и ручной импорт. Продукт работает и без
этого каталога — экран и API появляются, как только рядом с приложением лежит
`catalog.json`.

## Состав

```
ontology-pack/
  catalog.json            каталог: идентификатор, домен, лицензия, формат, sha256, размер
  data/                   файлы поставки (20 seed-онтологий)
  cache/                  расширенные онтологии, скачанные по запросу (в git не входит)
```

| Уровень | Пакеты | Откуда файл |
|---|---|---|
| `seed` | prov-o, org, skos, skos-xl, foaf, dcat, sosa, ssn, time, wgs84, gist, bfo, iao, saref, saref4bldg, schema-org, geonames, qudt-unit, qudt-quantitykind, palantir-ontology-shape | `data/`, офлайн |
| `extended` | obi, envo, doid, go, chebi | `cache/`, `fetch --id <id>` с проверкой sha256 |

Каждый пакет закреплён по sha256; `check` падает, если файл подменён или не разбирается
как RDF.

## Команды

```bash
python3 tools/ontology_pack.py list                  # что есть в каталоге
python3 tools/ontology_pack.py check                 # гейт целостности (входит в G0)
python3 tools/ontology_pack.py fetch --id obi        # скачать расширенную онтологию
python3 tools/ontology_pack.py install --id prov-o   # поставить одну
python3 tools/ontology_pack.py install --tier seed   # поставить всю поставку
python3 tools/ontology_pack.py bundle --out release/uoee-ontologies-extended.zip
```

Расширенные онтологии распространяются отдельным архивом
(`uoee-ontologies-extended-1.1.0.zip`, в нём OBI, ENVO и DOID с манифестом
sha256). Офлайн-путь без сети:

```bash
unzip -o uoee-ontologies-extended-1.1.0.zip -d ontology-pack/
python3 tools/ontology_pack.py verify          # сверка sha256 с каталогом
python3 tools/ontology_pack.py install --id obi
```

GO и ChEBI в архив не входят: это сотни мегабайт, их берут командой
`fetch --id go` / `fetch --id chebi` по требованию.

## API

| Метод | Путь | Смысл |
|---|---|---|
| GET | `/api/v1/ontology-packs` | каталог с состоянием установки и сводкой |
| GET | `/api/v1/ontology-packs/{id}` | карточка пакета |
| POST | `/api/v1/ontology-packs/{id}/fetch` | скачать в кэш и проверить sha256 |
| POST | `/api/v1/ontology-packs/{id}/install` | импорт в библиотеку |
| POST | `/api/v1/ontology-packs/install?tier=seed` | поставить набор |

## Как установка попадает в конструктор

`backend/services/ontology_packs.py`:

1. берёт файл из `data/` (seed) или `cache/` (extended) и сверяет sha256;
2. находит или создаёт рабочую область `ws-ontology-library` — онтологии не смешиваются
   с рабочими моделями;
3. вызывает обычный импорт `backend/services/import_.py`, поэтому модель получает
   ревизию, провенанс, loss-report и диагностику как при ручной загрузке;
4. запоминает связку «sha256 источника → модель», поэтому повторная установка
   переиспользует модель, а переименование её не ломает.

## Как добавить свою онтологию

1. положить файл в `data/`;
2. добавить запись в `catalog.json` (поля `id`, `title`, `domain`, `licence`,
   `licence_url`, `homepage`, `format`, `filename`, `tier`, `summary`, `tags`);
3. выполнить `python3 tools/ontology_pack.py check --repin` — инструмент посчитает
   sha256 и размер, после чего каталог снова согласован.

## Происхождение и лицензии

Все seed-файлы взяты из официальных публикаций W3C, OMG, OBO Foundry, schema.org,
GeoNames, QUDT и Semantic Arts; лицензия и ссылка на источник указаны в каждой записи
каталога и показываются в интерфейсе. `palantir-ontology-shape` — не файл Palantir,
а эталонная схема примитивов (Object Type, Property, Link Type, Action Type,
Interface), собранная по публичной документации: Palantir Foundry не публикует свою
онтологию в OWL.
