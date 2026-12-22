#!/usr/bin/env python3
"""Loopback CORS relay for LLM endpoints that do not serve browser CORS.

Usage:
  python3 tools/llm-relay.py
  RELAY_TARGET=https://token-plan.maas.qwencloudapi.com python3 tools/llm-relay.py

The client sends the normal OpenAI-compatible path. With a fixed target the
relay forwards it verbatim. With no fixed target the X-LLM-Target header names
the real base URL, and the host must be in the allowlist.
"""
import http.server
import json
import os
import sys
import urllib.error
import urllib.request
from urllib.parse import urlparse

ALLOW = {
    "token-plan.maas.qwencloudapi.com", "dashscope-intl.aliyuncs.com",
    "dashscope.aliyuncs.com", "api.openai.com", "api.anthropic.com",
    "openrouter.ai", "api.deepseek.com", "generativelanguage.googleapis.com",
    "localhost", "127.0.0.1", "::1", "[::1]",
}
FIXED = os.environ.get("RELAY_TARGET", "").rstrip("/")
PORT = int(os.environ.get("RELAY_PORT", "8787"))


class Handler(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization,Content-Type,Accept,X-LLM-Target")
        self.send_header("Access-Control-Max-Age", "86400")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def _target(self):
        target = self.headers.get("X-LLM-Target") or FIXED
        if not target:
            raise ValueError("no target: set RELAY_TARGET or X-LLM-Target")
        parsed = urlparse(target)
        host = parsed.hostname or ""
        if host not in ALLOW and not host.endswith(".aliyuncs.com"):
            raise ValueError("host not allowed: " + host)
        return target.rstrip("/")

    def _proxy(self):
        try:
            target = self._target()
        except ValueError as exc:
            body = json.dumps({"error": {"code": "LLM-RELAY-HOST", "message": str(exc)}}).encode()
            self.send_response(400)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)
            return
        length = int(self.headers.get("Content-Length", "0") or 0)
        body = self.rfile.read(length) if length else None
        req = urllib.request.Request(target + self.path, data=body, method=self.command)
        for name in ("Authorization", "Content-Type", "Accept"):
            if self.headers.get(name):
                req.add_header(name, self.headers[name])
        try:
            with urllib.request.urlopen(req, timeout=180) as res:
                data, code, ctype = res.read(), res.status, res.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as exc:
            data, code, ctype = exc.read(), exc.code, exc.headers.get("Content-Type", "application/json")
        except Exception as exc:  # network failure: return JSON, never a browser "Failed to fetch"
            data = json.dumps({"error": {"code": "LLM-RELAY-NETWORK", "message": str(exc)}}).encode()
            code, ctype = 502, "application/json"
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.end_headers()
        self.wfile.write(data)

    do_GET = _proxy
    do_POST = _proxy

    def log_message(self, *args):
        # Never print Authorization or the key-bearing URL.
        pass


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print("LLM relay on http://127.0.0.1:%d  target=%s" % (PORT, FIXED or "X-LLM-Target"), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
