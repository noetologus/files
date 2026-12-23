#!/usr/bin/env python3
"""Loopback CORS relay for LLM endpoints that do not serve browser CORS.

Usage:
  python3 tools/llm-relay.py
  RELAY_TARGET=https://token-plan.maas.qwencloudapi.com python3 tools/llm-relay.py

The client sends the normal OpenAI-compatible path. With a fixed target the
relay forwards it verbatim. With no fixed target the X-LLM-Target header names
the real base URL, and the host must be in the allowlist.

GET /__relay is the liveness contract: the LLM panel asks it before a request,
so a relay that was never started reports LLM-RELAY-DEAD instead of looking
like a provider outage. It never echoes the Authorization header.
"""
import http.server
import json
import os
import sys
import urllib.error
import urllib.request
from urllib.parse import urlparse

RELAY_ID = "u3ve.llm-relay/1.0"
TOKEN_PLAN_HOST = "token-plan.maas.qwencloudapi.com"
# qwencloudapi.com is the host with a DNS record; the qwencodeapi.com spelling
# is canonicalised here so a copied note does not become an unreachable target.
HOST_ALIASES = {"token-plan.maas.qwencodeapi.com": TOKEN_PLAN_HOST}
ALLOW = {
    TOKEN_PLAN_HOST, "dashscope-intl.aliyuncs.com",
    "dashscope.aliyuncs.com", "api.openai.com", "api.anthropic.com",
    "openrouter.ai", "api.deepseek.com", "generativelanguage.googleapis.com",
    "localhost", "127.0.0.1", "::1", "[::1]",
}


def canonical(url: str) -> str:
    parsed = urlparse(url)
    host = parsed.hostname or ""
    port = f":{parsed.port}" if parsed.port else ""
    alias = HOST_ALIASES.get(host)
    if alias:
        host = alias
    if host == "token-plan.maas.qwencloudapi.com" or host.endswith(".aliyuncs.com"):
        # The one-liner in the docs names the host; every Qwen route lives under
        # /compatible-mode/v1, so a bare host would forward to /chat/completions
        # and 404. Accept the host alone and complete it.
        path = parsed.path.rstrip("/")
        if path in ("", "/v1"):
            path = "/compatible-mode/v1"
        return f"{parsed.scheme or 'https'}://{host}{port}{path}"
    return url


FIXED = canonical(os.environ.get("RELAY_TARGET", "").rstrip("/"))
PORT = int(os.environ.get("RELAY_PORT", "8787"))


def alias_note(raw: str) -> str:
    host = (urlparse(raw).hostname or "") if raw else ""
    return "" if not HOST_ALIASES.get(host) else f"  (alias {host} -> {HOST_ALIASES[host]}: the alias does not resolve)"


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

    def _liveness(self):
        body = json.dumps({"ok": True, "relay": RELAY_ID, "target": FIXED, "port": PORT,
                           "allowed": sorted(ALLOW), "aliases": HOST_ALIASES}).encode()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _target(self):
        # A fixed target is the operator's choice and wins over the header:
        # `RELAY_TARGET=... python3 tools/llm-relay.py` must forward to that
        # base even though the panel always sends X-LLM-Target with its Base URL.
        if FIXED:
            return FIXED
        target = self.headers.get("X-LLM-Target")
        if not target:
            raise ValueError("no target: set RELAY_TARGET or X-LLM-Target")
        target = canonical(target)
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

    do_POST = _proxy

    def do_GET(self):
        if urlparse(self.path).path.rstrip("/") == "/__relay":
            self._liveness()
            return
        self._proxy()

    def log_message(self, *args):
        # Never print Authorization or the key-bearing URL.
        pass


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    raw = os.environ.get("RELAY_TARGET", "")
    print("LLM relay %s on http://localhost:%d  target=%s%s"
          % (RELAY_ID, PORT, FIXED or "X-LLM-Target", alias_note(raw)), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
