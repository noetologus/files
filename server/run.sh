#!/usr/bin/env bash
# Run the optional deep-analysis API. The version directory stays small; the
# interpreter and models come from the shared mathesis-library.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LIB="${MATHESIS_LIBRARY:-/srv/mathesis/library}"
PY="${MATHESIS_PYTHON:-$LIB/venvs/shared/bin/python}"

if [ ! -x "$PY" ]; then
  echo "shared Python not found: $PY" >&2
  echo "run: MATHESIS_LIBRARY=$LIB $ROOT/mathesis-library/bootstrap.sh" >&2
  exit 1
fi

export PYTHONPATH="$ROOT/server:$LIB/models:${PYTHONPATH:-}"
export MATHESIS_LIBRARY="$LIB"
exec "$PY" -m uvicorn mathesis_api.app:app \
  --host "${HOST:-127.0.0.1}" \
  --port "${PORT:-8000}" \
  --workers "${WORKERS:-2}" \
  --proxy-headers
