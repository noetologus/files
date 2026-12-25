"""FastAPI-приложение UOEE: маршруты, статика, обработчики ошибок."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.api import (
    errors,
    routes_edit,
    routes_import,
    routes_meta,
    routes_semantics,
    routes_ui,
)
from backend.core.config import SETTINGS
from backend.db.session import init_db

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"


def create_app(init_database: bool = True) -> FastAPI:
    """Собирает приложение; статика монтируется, если фронтенд собран."""
    if init_database:
        init_db()
    app = FastAPI(title="UOEE", version="1.0.0",
                  description="Universal Ontology Engineering Environment (ТЗ-115)")
    errors.install(app)
    app.include_router(routes_import.router)
    app.include_router(routes_semantics.router)
    app.include_router(routes_meta.router)
    app.include_router(routes_edit.router)
    app.include_router(routes_ui.router)
    if FRONTEND.exists():
        app.mount("/static", StaticFiles(directory=FRONTEND / "static"), name="static")

        @app.get("/", include_in_schema=False)
        def index() -> FileResponse:
            return FileResponse(FRONTEND / "index.html")

        @app.get("/ui/{screen}", include_in_schema=False)
        def ui_screen(screen: str) -> FileResponse:
            return FileResponse(FRONTEND / "index.html")
    return app


app = create_app()
