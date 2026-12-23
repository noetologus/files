#!/usr/bin/env python3
"""Prove the loopback relay forwards only allowlisted targets and adds CORS."""
import importlib.util
import json
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

checks = []


def check(name, ok, detail=""):
    checks.append((name, bool(ok), str(detail)))
    print(("ok " if ok else "FAIL ") + name + (" · " + str(detail) if detail else ""))


class Target(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"object": "list", "data": [{"id": "qwen-flash"}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def main():
    target_port, relay_port = free_port(), free_port()
    target = ThreadingHTTPServer(("127.0.0.1", target_port), Target)
    threading.Thread(target=target.serve_forever, daemon=True).start()
    env = dict(os.environ, RELAY_TARGET="", RELAY_PORT=str(relay_port))
    proc = subprocess.Popen([sys.executable, "tools/llm-relay.py"], env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = "http://127.0.0.1:%d" % relay_port
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(urllib.request.Request(base + "/v1/models", method="OPTIONS"), timeout=1)
                break
            except urllib.error.HTTPError:
                break
            except Exception:
                time.sleep(0.05)
        req = urllib.request.Request(base + "/v1/models", headers={"X-LLM-Target": "http://127.0.0.1:%d" % target_port})
        with urllib.request.urlopen(req, timeout=5) as res:
            body = json.loads(res.read())
            check("relay.forward", body["data"][0]["id"] == "qwen-flash", json.dumps(body))
            check("relay.cors", res.headers.get("Access-Control-Allow-Origin") == "*", res.headers.get("Access-Control-Allow-Origin"))
        try:
            urllib.request.urlopen(urllib.request.Request(base + "/v1/models", headers={"X-LLM-Target": "https://evil.example"}), timeout=3)
            check("relay.host-allowlist", False, "evil.example was accepted")
        except urllib.error.HTTPError as exc:
            check("relay.host-allowlist", exc.code == 400, exc.code)
        spec = importlib.util.spec_from_file_location("llm_relay", "tools/llm-relay.py")
        relay = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(relay)
        host_only = "https://token-plan.maas.qwencloudapi.com"
        full = host_only + "/compatible-mode/v1"
        check("relay.qwen-host-completed", relay.canonical(host_only) == full, relay.canonical(host_only))
        check("relay.qwen-path-kept", relay.canonical(full) == full, relay.canonical(full))
        check("relay.alias-completed", relay.canonical("https://token-plan.maas.qwencodeapi.com") == full,
              relay.canonical("https://token-plan.maas.qwencodeapi.com"))
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
        target.shutdown()
    failed = [c for c in checks if not c[1]]
    print("V30.1 RELAY · %d/%d checks passed" % (len(checks) - len(failed), len(checks)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
