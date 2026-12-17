import os
from pydantic_settings import BaseSettings


def _default_database_url() -> str:
    """Use writable /tmp SQLite on Vercel when DATABASE_URL is not configured."""
    if os.getenv("VERCEL"):
        return "sqlite+aiosqlite:////tmp/applymate.db"
    return "sqlite+aiosqlite:///./applymate.db"


class Settings(BaseSettings):
    DATABASE_URL: str = _default_database_url()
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
    REMOTIVE_API_URL: str = "https://remotive.com/api/remote-jobs"
    ARBEITNOW_API_URL: str = "https://www.arbeitnow.com/api/job-board-api"
    FRONTEND_URL: str = "http://localhost:5173"
    ENVIRONMENT: str = "development"

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
