# Mathesis v23 — deploy guide

This release keeps the original static, offline-first stand and adds an
**optional** CPU-only deep-analysis backend. The browser still runs the
deterministic Mathesis core. The backend adds multilingual syntax, Russian
morphology and symbolic/dimensional verification, and stores runs in a database.

## Architecture

```text
browser
  ├─ index.html / mathesis.html / synthesis.html   static, offline
  ├─ assets/mathesis/*                             deterministic JS core
  └─ assets/application/deep-api.js                optional /api calls

nginx  /  ───────────────► static files
       /api/ ────────────► FastAPI (uvicorn, 2 workers)
                              ├─ spaCy sm: ru / nl / en
                              ├─ pymorphy3: Russian morphology
                              ├─ SymPy: equation parsing
                              ├─ Pint: dimensions and unit aliases
                              ├─ Z3: linear feasibility
                              └─ SQLAlchemy ─► PostgreSQL (or SQLite)
```

No GPU, no PyTorch, no transformers, no LLM weights. The shared library is
CPU-only and intentionally small.

## What the backend adds

- **Russian**: `pymorphy3` normal form, case, gender, number; spaCy dependency
  tree for subject/object and adjective+noun head selection.
- **Dutch**: `nl_core_news_sm` tokenisation, lemmas, POS and dependencies.
  The deterministic Mathesis lexicon now carries Dutch stopwords, verbs,
  adjectives and noun keepers, so a Dutch sentence produces a bank as well as
  a parse. Use `lang: "nl"` or let `auto` detect it from stopwords.
- **English**: `en_core_web_sm` as the fallback model.
- **Units**: exact `Pint` parsing with Russian/engineering aliases
  (`МВт → MW`, `МВт·ч → MWh`, `€ → EUR`, `°C → degC`).
- **Math**: parses every equation and constraint, checks free symbols, compares
  dimensions on both sides, detects `solution.conflict` (range on an equation
  target), and checks linear bounds/constraints with Z3.
- **Persistence**: runs, banks and feedback in PostgreSQL/SQLite.

The response always includes the original `report` and `bank`; the deep layer
is additive under `bank.meta.deep` and `report.meta.deep`.

## Quick start: shared library + SQLite

```bash
# once per host
sudo mkdir -p /srv/mathesis/library
sudo chown -R mathesis:mathesis /srv/mathesis/library
MATHESIS_LIBRARY=/srv/mathesis/library ./mathesis-library/bootstrap.sh

# run the API
export MATHESIS_LIBRARY=/srv/mathesis/library
export DATABASE_URL=sqlite:////srv/mathesis/current/server/data/mathesis.db
./server/run.sh
```

Open `http://127.0.0.1:8000/api/health`, then serve the static tree through
nginx using `deploy/nginx-mathesis-api.conf`.

## Standard frontend-backend-DB: Docker Compose

```bash
cd deploy
POSTGRES_PASSWORD='replace-me' MATHESIS_PORT=8080 \
  docker compose -f docker-compose.mathesis.yml up -d --build
```

The first `api` start runs `mathesis-library/bootstrap.sh` into the
`mathesis-library` volume. Later versions and rebuilds reuse that volume, so
Python packages and spaCy models are downloaded once per host, not once per
version.

## Version layout

```text
/srv/mathesis/
  current -> releases/v24.0     # nginx root and systemd WorkingDirectory
  releases/v24.0/               # code only, small
  releases/v24.0/
  library/                      # shared venv, pip cache, models
```

A new version only needs its own release directory and the same
`MATHESIS_LIBRARY`. If a version needs incompatible packages:

```bash
MATHESIS_VENV=/srv/mathesis/library/venvs/v24 \
  ./mathesis-library/bootstrap.sh
MATHESIS_PYTHON=/srv/mathesis/library/venvs/v24/bin/python ./server/run.sh
```

## Frontend deep parse

`mathesis.html` has a **Deep parse · server** button and a language selector
(`auto / ru / nl / en`). The button sends the local report and bank to
`POST /api/enrich`. If the backend is missing, the offline result stays on
screen and the status line says so. Nothing in the static core depends on the
network.

Set a different API origin before loading the page if needed:

```html
<script>window.MATHESIS_API_BASE = "https://api.example.com/api";</script>
```

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | DB, models, node, package versions |
| `GET` | `/api/version` | API contract |
| `POST` | `/api/analyze` | full text → report + bank + deep + validation |
| `POST` | `/api/enrich` | enrich an existing report/bank |
| `POST` | `/api/validate` | symbolic/dimensional check only |
| `POST` | `/api/banks` | save a bank |
| `GET` | `/api/banks/{id}` | load a bank |
| `GET` | `/api/runs` | recent runs |
| `POST` | `/api/feedback` | operator rating/correction |
| `GET` | `/api/library/status` | shared library inventory |

`POST /api/analyze` accepts `{"text": "...", "lang": "auto"}`. If no
`report`/`bank` is supplied, the API calls `tools/mathesis-cli.js` through
Node. The browser normally sends its local bank, so Node is optional for the
UI path but required for headless API-only analysis.

## Environment

See `deploy/mathesis-api.env.example`. Important values:

- `MATHESIS_LIBRARY` — shared venv/cache root;
- `DATABASE_URL` — SQLite or `postgresql+psycopg://...`;
- `MATHESIS_CORS_ORIGINS` — comma-separated origins, default `*` for local;
- `MATHESIS_SAVE_RUNS` — persist every analysis;
- `MATHESIS_MAX_TEXT` / `MATHESIS_MAX_TOKENS` — request and response bounds.

## Tests

```bash
python3 -m pytest server/tests -q
node tests/run.js
node tools/mathesis-check.js
bash tools/gates.sh --fast
```

The Python tests use `TestClient` and a temporary SQLite database; they do not
need a running server or Postgres. Model-dependent tests skip when the model is
not installed.
