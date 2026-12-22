#!/usr/bin/env bash
# Start the loopback LLM relay and the static stand, then print the panel setup.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="${1:-${RELAY_TARGET:-https://token-plan.maas.qwencloudapi.com}}"
RELAY_PORT="${RELAY_PORT:-8787}"
STAND_PORT="${STAND_PORT:-8080}"
cd "$ROOT" || exit 1
RELAY_TARGET="$TARGET" RELAY_PORT="$RELAY_PORT" python3 tools/llm-relay.py >/tmp/u3ve-llm-relay.log 2>&1 &
RELAY_PID=$!
python3 -m http.server "$STAND_PORT" --bind 127.0.0.1 >/tmp/u3ve-stand.log 2>&1 &
STAND_PID=$!
trap 'kill "$RELAY_PID" "$STAND_PID" 2>/dev/null' INT TERM EXIT
cat <<EOF
U3VE local LLM setup
  stand:  http://localhost:$STAND_PORT/mathesis.html
  relay:  http://localhost:$RELAY_PORT  -> $TARGET
  Provider: Qwen · Alibaba Model Studio
  Base URL: http://localhost:$RELAY_PORT/compatible-mode/v1
  Model:    exact id from /models (for example qwen-flash)
  JSON:     Ask in the prompt
  Proxy:    leave empty in transparent mode
Press Ctrl+C to stop both servers.
EOF
wait
