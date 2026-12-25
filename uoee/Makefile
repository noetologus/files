SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
.DELETE_ON_ERROR:
.DEFAULT_GOAL := help
MS ?= M0
PY ?= python3
NPM ?= npm
BACK := backend
FRONT := frontend
TS := $(shell date -u +%Y%m%dT%H%M%SZ)
NEXT = $(shell python3 -c "import json;print(json.load(open('.agent/state.json'))['next'])")
MS_STATE = $(shell python3 -c "import json;print(json.load(open('.agent/state.json'))['milestone'])")
export UOEE_LOCALE := ru
export PYTHONHASHSEED := 42

.PHONY: help bootstrap dev run migrate seed fixtures test lint types arch sec perf semantic mutation ui i18n help-check traceability ui-registry anti-stub gates checkpoint bundle resume clean

help: ## список целей
	@grep -E '^[a-z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN{FS=":.*?## "}{printf "  %-16s %s\n",$$1,$$2}'

bootstrap: ## зависимости, БД, хуки
	$(PY) -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
	cd $(FRONT) && $(NPM) ci
	$(PY) -m pre_commit install
	$(MAKE) migrate

dev: ## backend + frontend в режиме разработки
	docker compose up -d db store
	. .venv/bin/activate && uvicorn backend.api.main:app --reload &
	cd $(FRONT) && $(NPM) run dev

run: ## production-запуск
	docker compose up --build -d

migrate: ## миграции + проверка дрейфа
	. .venv/bin/activate && alembic upgrade head && alembic check

seed: ## демонстрационный набор реальных моделей
	. .venv/bin/activate && $(PY) -m backend.tools.seed_demo

fixtures: ## детерминированные наборы 1k/10k/100k/1M
	. .venv/bin/activate && $(PY) tools/gen_fixtures.py --seed 42 --sizes 1000,10000,100000,1000000

test: ## T0–T4
	. .venv/bin/activate && pytest tests/unit tests/contract tests/property tests/golden tests/integration --cov=$(BACK) --cov-branch --cov-report=xml
	cd $(FRONT) && $(NPM) run test -- --coverage

lint: ## L3+L5+L6
	. .venv/bin/activate && ruff check . && ruff format --check . && radon cc -n B $(BACK) && interrogate -f 95 $(BACK)
	cd $(FRONT) && $(NPM) run lint && npx knip

types: ## L2
	. .venv/bin/activate && mypy --strict $(BACK)
	cd $(FRONT) && npx tsc --noEmit

arch: ## L1
	. .venv/bin/activate && lint-imports
	cd $(FRONT) && npx depcruise --config .dependency-cruiser.js src

sec: ## L4 + T8
	. .venv/bin/activate && bandit -ll -r $(BACK) && semgrep --config semgrep --error && pip-audit
	cd $(FRONT) && $(NPM) audit --audit-level=high
	gitleaks detect --no-banner --redact
	. .venv/bin/activate && pytest tests/security

perf: ## T7 бюджеты
	$(MAKE) fixtures
	. .venv/bin/activate && pytest tests/perf --benchmark-json=ci/perf.json && $(PY) tools/perf_gate.py ci/perf.json docs/budgets.yaml

semantic: ## T5 сохранность смысла + детерминизм
	. .venv/bin/activate && pytest tests/semantic tests/migration && $(PY) tools/determinism_check.py

mutation: ## T9 качество тестов
	. .venv/bin/activate && $(PY) tools/mutation_gate.py --min-core 80 --min-rest 75
	cd $(FRONT) && npx stryker run && $(PY) ../tools/mutation_gate.py --frontend --min 70

ui: ## T6+L9 прокликивание 100% реестра и всех values
	cd $(FRONT) && npx playwright test e2e/crawler.spec.ts e2e/screens e2e/a11y.spec.ts
	$(PY) tools/ui_registry_check.py --coverage 1.0 --values-coverage 1.0

i18n: ## L10 русская локализация
	$(PY) tools/i18n_check.py --default ru --coverage 1.0 --no-hardcoded --cyrillic-hotkeys

help-check: ## L11 справка и подсказки
	$(PY) tools/help_check.py --ui-coverage 1.0 --errors-coverage 1.0 --examples-executed

traceability: ## 697/697 + REQ
	$(PY) tools/traceability.py --registry UOEE_registry.json --map docs/traceability.csv --require-all

ui-registry: ## реестр == код
	$(PY) tools/ui_registry_check.py --extract --diff contracts/ui-registry.json

anti-stub: ## AST-01..AST-17
	$(PY) tools/anti_stub.py $(BACK) $(FRONT)/src

gates: ## все гейты вехи MS
	bash ci/gates.sh --ms $(MS)

g0: ; @bash ci/gates.sh --gate G0
g1: ; @bash ci/gates.sh --gate G1
g2: ; @bash ci/gates.sh --gate G2
g3: ; @bash ci/gates.sh --gate G3
g4: ; @bash ci/gates.sh --gate G4
g5: ; @bash ci/gates.sh --gate G5
g6: ; @bash ci/gates.sh --gate G6
g7: ; @bash ci/gates.sh --gate G7
g8: ; @bash ci/gates.sh --gate G8
g9: ; @bash ci/gates.sh --gate G9
g10: ; @bash ci/gates.sh --gate G10
g11: ; @bash ci/gates.sh --gate G11
g12: ; @bash ci/gates.sh --gate G12

checkpoint: ## WIP-коммит + push (защита от падения песочницы)
	git add -A
	git commit -m "checkpoint($(NEXT)): partial [WIP-SAFE]" || true
	git push -u origin HEAD

bundle: ## автономная копия всей истории
	mkdir -p .agent/checkpoints && git bundle create .agent/checkpoints/uoee-$(TS).bundle --all

resume: ## восстановление после сбоя песочницы
	cat .agent/state.json && $(MAKE) bootstrap && bash ci/gates.sh --ms $(MS_STATE)

clean:
	rm -rf .pytest_cache .mypy_cache coverage $(FRONT)/dist $(FRONT)/playwright-report
