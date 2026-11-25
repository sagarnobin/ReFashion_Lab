from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Root .env (repo root), resolved from this file so it works from any cwd.
ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_ENV, env_file_encoding="utf-8", extra="ignore")

    database_url: str = ""
    supabase_url: str = ""
    supabase_service_key: str = ""
    jwt_secret: str = "change-me-to-a-long-random-string"
    admin_email: str = "lab@refashionlab.example"
    admin_password: str = "change-me"
    gemini_api_key: str = ""
    groq_api_key: str = ""
    ai_notes: str = "on"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def db_url(self) -> str:
        return self.database_url or "sqlite:///./refashion.db"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
