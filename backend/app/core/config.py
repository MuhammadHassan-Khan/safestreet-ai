from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Runtime configuration. Secrets come only from backend environment variables."""

    model_config = SettingsConfigDict(env_file=str(BACKEND_DIR / ".env"), extra="ignore")

    app_name: str = "SafeStreets AI"
    environment: str = "development"
    demo_mode: bool = True

    # SQLite is the zero-setup default. Set DATABASE_URL to a PostgreSQL/PostGIS DSN in production:
    # postgresql+psycopg://safestreets:safestreets@localhost:5432/safestreets
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'safestreets.db').as_posix()}"

    jwt_secret: str = "dev-only-change-me-in-production-please"
    jwt_algorithm: str = "HS256"
    jwt_expires_minutes: int = 60 * 12

    upload_dir: str = str(BACKEND_DIR / "uploads")
    max_upload_bytes: int = 5 * 1024 * 1024  # 5 MB
    allowed_image_types: tuple[str, ...] = ("image/jpeg", "image/png", "image/webp")

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    agent_timeout_seconds: float = 20.0
    agent_max_retries: int = 2
    agent_retry_backoff_seconds: float = 0.2

    # Optional. When present (and DEMO_MODE=false) LLM-assisted classification is enabled.
    openai_api_key: str | None = None
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str = "https://api.openai.com/v1"
    openai_timeout_seconds: float = 20.0

    rate_limit_per_minute: int = 30

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def llm_enabled(self) -> bool:
        return bool(self.openai_api_key) and not self.demo_mode


@lru_cache
def get_settings() -> Settings:
    return Settings()
