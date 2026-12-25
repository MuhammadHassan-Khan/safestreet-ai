from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import admin, agents, auth, dashboard, incidents, notifications, ws
from app.core.config import get_settings
from app.core.logging import get_logger, setup_logging
from app.database.seed import ensure_reference_data, ensure_users, seed_demo_data
from app.database.session import Base, engine

setup_logging()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    Base.metadata.create_all(bind=engine)
    ensure_reference_data()
    if settings.demo_mode:
        try:
            ensure_users()
            await seed_demo_data()
        except Exception as exc:  # pragma: no cover - keep the API alive even if seeding fails
            logger.exception("Demo seed failed: %s", exc)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="SafeStreets AI API",
        version="0.1.0",
        description=(
            "AI-powered street safety reporting and incident response platform. "
            "Report. Alert. Protect. Build Safer Streets."
        ),
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.include_router(auth.router)
    application.include_router(incidents.router)
    application.include_router(dashboard.router)
    application.include_router(agents.router)
    application.include_router(notifications.router)
    application.include_router(admin.router)
    application.include_router(ws.router)

    @application.get("/api/health")
    def health():
        return {
            "status": "ok",
            "app": settings.app_name,
            "demo_mode": settings.demo_mode,
            "database": engine.dialect.name,
            "llm_enabled": settings.llm_enabled,
            "version": "0.1.0",
        }

    @application.get("/")
    def root():
        return {
            "name": "SafeStreets AI API",
            "tagline": "Report. Alert. Protect. Build Safer Streets.",
            "docs": "/docs",
            "health": "/api/health",
            "pilot_city": "Karachi, Pakistan",
            "demo_mode": settings.demo_mode,
        }

    return application


app = create_app()
