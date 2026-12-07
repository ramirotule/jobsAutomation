#!/usr/bin/env bash
# Starts the search service locally on http://localhost:8000.
# First run creates ./venv (needs Python 3.10+, e.g. `brew install python@3.12`).
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -x venv/bin/uvicorn ]; then
  PY=$(command -v python3.12 || command -v python3.11 || command -v python3.10 || true)
  if [ -z "$PY" ]; then
    echo "Necesitás Python 3.10 o más nuevo: brew install python@3.12" >&2
    exit 1
  fi
  "$PY" -m venv venv
  venv/bin/pip install -q -r requirements.txt
fi

ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-http://localhost:3000}" exec venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000 "$@"
