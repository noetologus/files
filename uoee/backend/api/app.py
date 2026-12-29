"""FastAPI-приложение UOEE: маршруты, статика, обработчики ошибок."""
from __future__ import annotations

import hashlib
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.core.config import product_version
from backend.api import (
    errors,
    routes_edit,
    routes_import,
    routes_meta,
    routes_packs,
    routes_semantics,
    routes_ui,
)
from backend.core.config import SETTINGS
from backend.db.session import init_db

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"


def static_stamp(directory: Path) -> str:
    """Отпечаток содержимого статики: ссылки в HTML получают `?b=…` и не живут в кэше."""
    digest = hashlib.sha256()
    for path in sorted(directory.rglob("*")):
        if path.is_file():
            digest.update(path.name.encode("utf-8"))
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


def render_index(index_html: Path, stamp: str) -> str:
    """Подставляет отпечаток в ссылки на статику."""
    return index_html.read_text(encoding="utf-8").replace("__BUILD__", stamp)


class RevalidatingStaticFiles(StaticFiles):
    """Статика с обязательной ревалидацией: после обновления клиент не держит старый JS."""

    def file_response(self, *args, **kwargs) -> Response:
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


def create_app(init_database: bool = True) -> FastAPI:
    """Собирает приложение; статика монтируется, если фронтенд собран."""
    if init_database:
        init_db()
    app = FastAPI(title="UOEE", version=product_version(),
                  description="Universal Ontology Engineering Environment (ТЗ-115)")
    errors.install(app)
    app.include_router(routes_import.router)
    app.include_router(routes_semantics.router)
    app.include_router(routes_meta.router)
    app.include_router(routes_edit.router)
    app.include_router(routes_ui.router)
    app.include_router(routes_packs.router)
    if FRONTEND.exists():
        app.mount("/static", RevalidatingStaticFiles(directory=FRONTEND / "static"), name="static")
        stamp = static_stamp(FRONTEND / "static")

        @app.get("/", include_in_schema=False)
        def index(request: Request) -> HTMLResponse:
            return HTMLResponse(render_index(FRONTEND / "index.html", stamp),
                                headers={"Cache-Control": "no-cache"})

        @app.get("/ui/{screen}", include_in_schema=False)
        def ui_screen(screen: str, request: Request) -> HTMLResponse:
            return HTMLResponse(render_index(FRONTEND / "index.html", stamp),
                                headers={"Cache-Control": "no-cache"})
    return app


app = create_app()
