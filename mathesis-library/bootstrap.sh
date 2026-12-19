#!/usr/bin/env bash
# One shared CPU-only dependency store for every Mathesis version.
#
#   MATHESIS_LIBRARY=/srv/mathesis/library ./mathesis-library/bootstrap.sh
#
# Versions keep only code; this directory keeps the venv, pip cache and spaCy
# models. Re-running is cheap: pip sees the cache and installed wheels.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB="${MATHESIS_LIBRARY:-/srv/mathesis/library}"
VENV="${MATHESIS_VENV:-$LIB/venvs/shared}"
CACHE="${MATHESIS_PIP_CACHE:-$LIB/pip-cache}"
REQ="${MATHESIS_REQUIREMENTS:-$HERE/requirements.txt}"
PYTHON="${PYTHON:-python3}"
MODELS="${MATHESIS_SPACY_MODELS:-ru_core_news_sm nl_core_news_sm en_core_web_sm}"

if ! command -v "$PYTHON" >/dev/null 2>&1; then
  echo "python3 is required" >&2
  exit 1
fi
mkdir -p "$LIB" "$CACHE" "$(dirname "$VENV")"
if [ ! -x "$VENV/bin/python" ]; then
  echo "== creating shared venv: $VENV"
  "$PYTHON" -m venv "$VENV"
fi
PY="$VENV/bin/python"
PIP="$VENV/bin/pip"

echo "== upgrading pip"
"$PIP" install --disable-pip-version-check --quiet --upgrade pip

echo "== installing requirements: $REQ"
PIP_CACHE_DIR="$CACHE" "$PIP" install --disable-pip-version-check --cache-dir "$CACHE" -r "$REQ"

for model in $MODELS; do
  if "$PY" - "$model" <<'PY' >/dev/null 2>&1
import sys
import spacy
spacy.load(sys.argv[1])
PY
  then
    echo "== model present: $model"
  else
    echo "== downloading model: $model"
    "$PY" -m spacy download "$model"
  fi
done

echo "== shared library ready"
echo "   venv:  $VENV"
echo "   cache: $CACHE"
echo "   run:   MATHESIS_LIBRARY=$LIB $VENV/bin/python -m uvicorn mathesis_api.app:app"
