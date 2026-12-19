# mathesis-library

One shared CPU-only dependency store for every Mathesis version on the host.
Version directories contain code and configuration only; this directory contains
the Python virtualenv, pip cache and spaCy models.

```text
/srv/mathesis/library/
  venvs/shared/          # one venv, reused by v23, v24, debug builds
  pip-cache/             # wheels survive redeploys and branch switches
  models/                # optional extra model files
```

## First deploy

```bash
sudo mkdir -p /srv/mathesis/library
sudo chown -R mathesis:mathesis /srv/mathesis/library
MATHESIS_LIBRARY=/srv/mathesis/library ./mathesis-library/bootstrap.sh
```

The bootstrap installs the pinned CPU stack and downloads the small spaCy
models:

- `ru_core_news_sm` — Russian syntax;
- `nl_core_news_sm` — Dutch syntax;
- `en_core_web_sm` — English syntax.

`pymorphy3` is used only for Russian morphology. No model is stored in git and
no version directory carries a private copy.

## Using it from a version

```bash
export MATHESIS_LIBRARY=/srv/mathesis/library
./server/run.sh
```

`server/run.sh` selects `$MATHESIS_LIBRARY/venvs/shared/bin/python` by default.
For an experimental build with incompatible dependencies, create a separate
venv, but keep the same pip cache:

```bash
MATHESIS_VENV=/srv/mathesis/library/venvs/experiment \
  MATHESIS_PIP_CACHE=/srv/mathesis/library/pip-cache \
  ./mathesis-library/bootstrap.sh
```

## Why these packages

| Package | Job | Approx. footprint |
|---|---|---|
| `spacy` + 3 × `*_sm` | tokenisation, lemmas, POS, dependency tree | ~60–100 MB |
| `pymorphy3` + Russian dict | Russian case/gender/number/normal form | ~10–20 MB |
| `sympy` | parse and compare equations symbolically | ~50–80 MB |
| `pint` | dimensional analysis and unit aliases | ~5 MB |
| `z3-solver` | linear feasibility of bounds + constraints | ~25–40 MB |
| `fastapi` + `uvicorn` | API | ~15–25 MB |
| `sqlalchemy` + `psycopg` | SQLite/Postgres persistence | ~10–20 MB |

No GPU, no PyTorch, no transformers, no LLM weights. The heavy work is
deterministic parsing and symbolic checking, which is the best quality per
megabyte for this stand.

## Model cache

spaCy models are installed into the shared venv by `spacy download`. The
`models/` directory is reserved for future `.onnx`/`.whl` artifacts that a
version may want to load explicitly. It is ignored by git and never packaged.
