import re
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Root .env (repo root), resolved from this file so it works from any cwd.
ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"

DEFAULT_JWT_SECRET = "change-me-to-a-long-random-string"
DEFAULT_PASSWORD = "change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_ENV, env_file_encoding="utf-8", extra="ignore")

    database_url: str = ""
    supabase_url: str = ""
    supabase_service_key: str = ""
    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_ttl_hours: int = 12
    admin_email: str = "lab@refashionlab.example"
    admin_password: str = DEFAULT_PASSWORD
    seed_member_password: str = DEFAULT_PASSWORD
    gemini_api_key: str = ""
    groq_api_key: str = ""
    # Route A guide models, tried in order: "provider:model" (provider = gemini or groq). The rulebook is
    # always the last fallback. Gemma 4 runs on the Gemini key: add "gemini:<gemma id>" once confirmed.
    guide_models: str = "gemini:gemini-3.5-flash-lite,groq:openai/gpt-oss-120b"
    guide_timeout_s: float = 10.0

    @property
    def guide_model_list(self) -> list[tuple[str, str]]:
        out = []
        for spec in self.guide_models.split(","):
            provider, _, model = spec.strip().partition(":")
            if provider in {"gemini", "groq"} and model:
                out.append((provider, model))
        return out
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    # Photos: Supabase Storage when SUPABASE_URL is set, else this local folder (booth / offline).
    photo_bucket: str = "garment-photos"
    photo_dir: str = str(Path(__file__).resolve().parents[1] / "uploads")
    photo_url_ttl_s: int = 3600

    @property
    def storage_url(self) -> str:
        """SUPABASE_URL, or derived from the pooler username `postgres.<project-ref>` in DATABASE_URL."""
        if self.supabase_url.strip():
            return self.supabase_url.strip()
        match = re.match(r"^[^:]+://postgres\.([a-z0-9]{20})[:@]", self.database_url.strip())
        return f"https://{match.group(1)}.supabase.co" if match else ""

    @property
    def use_supabase_storage(self) -> bool:
        return bool(self.storage_url and self.supabase_service_key.strip())

    @property
    def db_url(self) -> str:
        url = self.database_url.strip() or "sqlite:///./refashion.db"
        # Supabase hands out postgresql:// URLs; we use the psycopg 3 driver.
        if url.startswith("postgres://"):
            url = "postgresql://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @property
    def is_sqlite(self) -> bool:
        return self.db_url.startswith("sqlite")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def insecure_for_remote(self) -> list[str]:
        """Names of secrets that are missing or still default (values are never returned)."""
        problems: list[str] = []
        if not self.jwt_secret or self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32:
            problems.append("JWT_SECRET (needs 32+ random chars)")
        if "@" not in self.admin_email:
            problems.append("ADMIN_EMAIL")
        if not self.admin_password or self.admin_password == DEFAULT_PASSWORD or len(self.admin_password) < 8:
            problems.append("ADMIN_PASSWORD (needs 8+ chars, not the default)")
        if (
            not self.seed_member_password
            or self.seed_member_password == DEFAULT_PASSWORD
            or len(self.seed_member_password) < 8
        ):
            problems.append("SEED_MEMBER_PASSWORD (needs 8+ chars, not the default)")
        return problems


@lru_cache
def get_settings() -> Settings:
    return Settings()
