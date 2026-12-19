#!/usr/bin/env python3
"""Minimal ENTSO-E proxy for the U3VE/Atlas prototype.

The browser calls GET /api/entsoe?area=NL&dataset=actual-load&start=...&end=...
This server injects ENTSOE_API_KEY, validates the request against a fixed host
and a small whitelist, caches responses, and returns the original XML.

Run:
    ENTSOE_API_KEY=... python3 server/entsoe-proxy.py

Environment:
    ENTSOE_API_KEY   required; never logged or returned
    HOST             default 127.0.0.1; set 0.0.0.0 only behind a trusted proxy
    PORT             default 8787
    ALLOW_ORIGIN     optional; exact browser origin, or * for local development
    CACHE_SECONDS    default 600
    MAX_BYTES        default 8 MiB response cap
    CACHE_MAX        default 128 entries
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AREAS = {
    "NL": "10YNL----------L",
    "BE": "10YBE----------2",
    "DE": "10Y1001A1001A83F",
    "FR": "10YFR-RTE------C",
    "DK1": "10YDK-1--------W",
    "GB": "10YGB----------A",
    "NO2": "10YNO-2--------T",
    "SE3": "10Y1001A1001A46L",
    "ES": "10YES-REE------0",
    "IT": "10YIT-GRTN-----B",
    "PL": "10YPL-AREA-----S",
    "AT": "10YAT-APG------L",
    "CH": "10YCH-SWISSGRIDZ",
}

DATASETS = {
    "actual-load": {"documentType": "A65", "processType": "A16", "domain": "out"},
    "generation": {"documentType": "A75", "processType": "A16", "domain": "in"},
    "price": {"documentType": "A44", "processType": "", "domain": "both"},
    "flows": {"documentType": "A11", "processType": "A16", "domain": "both"},
    "generation-forecast": {"documentType": "A71", "processType": "A01", "domain": "out"},
    "load-forecast": {"documentType": "A65", "processType": "A01", "domain": "out"},
    "reserves": {"documentType": "A81", "processType": "A16", "domain": "both"},
}

CACHE: dict[str, tuple[float, bytes]] = {}
MAX_BYTES = int(os.environ.get("MAX_BYTES", str(8 * 1024 * 1024)))
CACHE_MAX = int(os.environ.get("CACHE_MAX", "128"))


def parse_iso(value: str, fallback: datetime) -> datetime:
    if not value:
        return fallback
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError as exc:
        raise ValueError(f"invalid ISO date: {value}") from exc


def entsoe_url(params: dict[str, str]) -> str:
    area = params.get("area", "NL")
    dataset = params.get("dataset", "actual-load")
    if area not in AREAS:
        raise ValueError("unknown area")
    if dataset not in DATASETS:
        raise ValueError("unknown dataset")
    spec = DATASETS[dataset]
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    end = parse_iso(params.get("end", ""), now)
    start = parse_iso(params.get("start", ""), end - timedelta(hours=24))
    if end <= start:
        raise ValueError("end must be after start")
    if end - start > timedelta(days=7):
        raise ValueError("range is limited to 7 days")
    eic = AREAS[area]
    query: dict[str, str] = {
        "securityToken": os.environ["ENTSOE_API_KEY"],
        "documentType": spec["documentType"],
        "periodStart": start.strftime("%Y%m%d%H%M"),
        "periodEnd": end.strftime("%Y%m%d%H%M"),
    }
    if spec["processType"]:
        query["processType"] = spec["processType"]
    if spec["domain"] in ("out", "both"):
        query["outBiddingZone_Domain"] = eic
    if spec["domain"] in ("in", "both"):
        query["in_Domain"] = eic
    return "https://web-api.tp.entsoe.eu/api?" + urllib.parse.urlencode(query)


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"Accept": "application/xml", "User-Agent": "u3ve-atlas-proxy/1.1"})
    with urllib.request.urlopen(req, timeout=25) as response:
        body = response.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError("ENTSO-E response exceeds MAX_BYTES")
    return body


class Handler(BaseHTTPRequestHandler):
    server_version = "U3VE-ENTSOE/1.0"

    def _security(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")

    def _cors(self) -> None:
        allowed = os.environ.get("ALLOW_ORIGIN", "").strip()
        origin = self.headers.get("Origin", "")
        if allowed and (allowed == "*" or origin == allowed):
            self.send_header("Access-Control-Allow-Origin", allowed if allowed != "*" else "*")
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Accept, Content-Type")

    def _json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._security()
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._security()
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/health":
            return self._json(200, {"ok": True, "service": "entsoe-proxy", "configured": bool(os.environ.get("ENTSOE_API_KEY"))})
        if parsed.path != "/api/entsoe":
            return self._json(404, {"error": "not found"})
        if len(parsed.query) > 2048:
            return self._json(400, {"error": "query is too long"})
        if not os.environ.get("ENTSOE_API_KEY"):
            return self._json(503, {"error": "ENTSOE_API_KEY is not configured"})
        try:
            params = dict(urllib.parse.parse_qsl(parsed.query))
            url = entsoe_url(params)
        except (KeyError, ValueError) as exc:
            return self._json(400, {"error": str(exc)})

        cache_key = urllib.parse.urlencode(sorted((k, v) for k, v in params.items() if k in {"area", "dataset", "start", "end"}))
        cached = CACHE.get(cache_key)
        ttl = int(os.environ.get("CACHE_SECONDS", "600"))
        if cached and time.time() - cached[0] < ttl:
            body = cached[1]
            self.send_response(200)
            self.send_header("Content-Type", "application/xml; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Cache", "HIT")
            self.send_header("Cache-Control", f"public, max-age={ttl}")
            self._security()
            self._cors()
            self.end_headers()
            self.wfile.write(body)
            return

        try:
            body = fetch(url)
        except urllib.error.HTTPError as exc:
            return self._json(502, {"error": f"ENTSO-E HTTP {exc.code}"})
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            return self._json(502, {"error": f"ENTSO-E request failed: {exc}"})
        CACHE[cache_key] = (time.time(), body)
        while len(CACHE) > CACHE_MAX:
            CACHE.pop(next(iter(CACHE)))
        self.send_response(200)
        self.send_header("Content-Type", "application/xml; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Cache", "MISS")
        self.send_header("Cache-Control", f"public, max-age={ttl}")
        self._security()
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        # The request query contains no secret; the token exists only in the
        # outbound URL. Keep the default access log for operational visibility.
        super().log_message(fmt, *args)


def main() -> None:
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8787"))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"ENTSO-E proxy listening on {host}:{port} (configured={bool(os.environ.get('ENTSOE_API_KEY'))})")
    server.serve_forever()


if __name__ == "__main__":
    main()
