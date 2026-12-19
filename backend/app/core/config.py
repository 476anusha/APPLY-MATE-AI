import os
from pydantic import model_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = ""
    POSTGRES_URL: str = ""
    POSTGRES_URL_NON_POOLING: str = ""
    STORAGE_DATABASE_URL: str = ""
    STORAGE_POSTGRES_URL: str = ""
    JWT_SECRET_KEY: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    GEMINI_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "applymate-files"
    ADZUNA_APP_ID: str = ""
    ADZUNA_API_KEY: str = ""
    ADZUNA_COUNTRY: str = "us"
    REMOTIVE_API_URL: str = "https://remotive.com/api/remote-jobs"
    ARBEITNOW_API_URL: str = "https://www.arbeitnow.com/api/job-board-api"
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "ApplyMate AI"
    SMTP_USE_TLS: bool = True
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    FRONTEND_URL: str = "http://localhost:5173"
    ENVIRONMENT: str = "development"

    @model_validator(mode="after")
    def _resolve_database_url(self) -> "Settings":
        """Fall back across Neon/Vercel Postgres env vars before local/tmp SQLite."""
        resolved = (
            self.DATABASE_URL
            or self.POSTGRES_URL
            or self.POSTGRES_URL_NON_POOLING
            or self.STORAGE_DATABASE_URL
            or self.STORAGE_POSTGRES_URL
            or ""
        ).strip()
        if not resolved:
            if os.getenv("VERCEL"):
                resolved = "sqlite+aiosqlite:////tmp/applymate.db"
            else:
                resolved = "sqlite+aiosqlite:///./applymate.db"
        self.DATABASE_URL = resolved
        return self

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
