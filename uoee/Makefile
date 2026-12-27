SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
.DELETE_ON_ERROR:
.DEFAULT_GOAL := help
MS ?= M0
PY ?= python3
BACK := backend
FRONT := frontend
TS := $(shell date -u +%Y%m%dT%H%M%SZ)
export UOEE_LOCALE := ru
export PYTHONHASHSEED := 42

.PHONY: help bootstrap run dev migrate seed test test-unit test-contract test-integration \
        lint types arch sec perf semantic ui i18n help-check traceability ui-registry \
        anti-stub spec gates checkpoint bundle release release-check clean

help: ## список целей
	@grep -E '^[a-z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN{FS=":.*?## "}{printf "  %-18s %s\n",$$1,$$2}'

bootstrap: ## зависимости и схема БД
	$(PY) -m pip install -r requirements.txt
	$(PY) -c "from backend.db.session import init_db; init_db()"

run: ## production-запуск (uvicorn)
	$(PY) -m uvicorn backend.api.app:app --host 0.0.0.0 --port 8000

dev: ## запуск с автоперезагрузкой
	$(PY) -m uvicorn backend.api.app:app --reload --host 0.0.0.0 --port 8000

migrate: ## схема БД
	$(PY) -c "from backend.db.session import init_db; init_db()"

seed: ## демонстрационный набор
	$(PY) -m backend.tools.seed_demo

test: ## все тесты
	$(PY) -m pytest tests -q

test-unit: ## только unit
	$(PY) -m pytest tests/unit -q

test-contract: ## контрактные тесты API и IR
	$(PY) -m pytest tests/contract -q

test-integration: ## интеграционные сценарии
	$(PY) -m pytest tests/integration -q

lint: ## статическая проверка python и js
	$(PY) tools/lint_check.py

types: ## проверка типов (mypy, если установлен)
	@if $(PY) -c "import mypy" 2>/dev/null; then $(PY) -m mypy $(BACK); else echo "SKIP: mypy не установлен"; fi

arch: ## границы слоёв
	$(PY) tools/arch_check.py

sec: ## тесты безопасности и статический анализ
	$(PY) -m pytest tests/security -q
	$(PY) tools/security_check.py

perf: ## бюджеты производительности
	$(PY) -m pytest tests/perf -q

semantic: ## сохранность смысла и детерминизм
	$(PY) -m pytest tests/semantic tests/migration tests/property tests/golden -q

ui: ## прокликивание реестра интерфейса (Playwright)
	$(PY) tools/ui_contract_gate.py --coverage 1.0

i18n: ## локализация ru/en
	$(PY) tools/i18n_check.py

help-check: ## справка и коды ошибок (L11 §26.8)
	$(PY) tools/help_check.py
	$(PY) tools/gen_ir_types.py --check

traceability: ## REQ -> элемент -> действие -> маршрут + 697/697 записей реестра
	$(PY) tools/traceability.py --map docs/traceability.csv --require-all
	$(PY) tools/registry_gate.py --check
	$(PY) tools/help_examples_check.py
	$(PY) tools/help_manifest_check.py
	$(PY) tools/help_center_check.py
	$(PY) tools/errors_explainer_check.py
	$(PY) tools/preview_trainer_check.py
	$(PY) tools/tour_check.py
	$(PY) tools/gen_keymap.py --check
	$(PY) tools/gen_help_manifest.py --check

ui-registry: ## реестр == код
	$(PY) tools/ui_registry_check.py --coverage 1.0 --values-coverage 1.0

anti-stub: ## поиск заглушек
	$(PY) tools/anti_stub.py $(BACK) $(FRONT)/static

spec: ## соответствие ТЗ-115
	$(PY) tools/spec_conformance.py

gates: ## все гейты вехи MS
	bash ci/gates.sh --ms $(MS)

checkpoint: ## WIP-коммит + push
	git add -A
	git commit -m "checkpoint($(TS)): partial [WIP-SAFE]" || true
	git push -u origin HEAD

release: ## архив поставки (продукт + тесты + гейты)
	$(PY) tools/build_release.py

release-check: ## свежесть архива поставки
	$(PY) tools/build_release.py --check

bundle: ## автономная копия истории
	mkdir -p .agent/checkpoints && git bundle create .agent/checkpoints/uoee-$(TS).bundle --all

clean:
	rm -rf .pytest_cache .mypy_cache ci/logs $(FRONT)/playwright-report
