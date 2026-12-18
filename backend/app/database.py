import asyncio
import os
from typing import AsyncGenerator
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from app.core.config import settings


def _normalize_db_url(raw_url: str) -> tuple[str, dict]:
    """Normalize Postgres/SQLite URLs for async drivers (asyncpg / aiosqlite)."""
    url = (raw_url or "").strip()

    # On Vercel, relative SQLite paths are read-only — redirect to /tmp
    if os.getenv("VERCEL") and url.startswith("sqlite") and ":////" not in url:
        url = "sqlite+aiosqlite:////tmp/applymate.db"

    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]
    elif url.startswith("postgresql+psycopg2://"):
        url = "postgresql+asyncpg://" + url[len("postgresql+psycopg2://"):]

    connect_args: dict = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    elif url.startswith("postgresql+asyncpg://"):
        parsed = urlparse(url)
        query = parse_qs(parsed.query)
        ssl_modes = query.pop("sslmode", [])
        query.pop("channel_binding", None)
        if ssl_modes and ssl_modes[0] in ("require", "verify-ca", "verify-full"):
            connect_args["ssl"] = "require"
        # Prevent asyncpg prepared-statement cache conflicts with PgBouncer / serverless poolers
        if os.getenv("VERCEL") or ":6543" in url or "-pooler" in url or "pooler.supabase.com" in url:
            connect_args["statement_cache_size"] = 0
        clean_query = urlencode(query, doseq=True)
        url = urlunparse(parsed._replace(query=clean_query))

    return url, connect_args


_db_url, _connect_args = _normalize_db_url(settings.DATABASE_URL)
_is_sqlite = _db_url.startswith("sqlite")

# SQLite needs connect_args; PostgreSQL uses pool settings
engine = create_async_engine(
    _db_url,
    echo=settings.ENVIRONMENT == "development",
    future=True,
    **({} if _is_sqlite else {"pool_pre_ping": True}),
    **({"connect_args": _connect_args} if _connect_args else {}),
)

async_session_maker = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""
    pass


_db_initialized = False
_db_init_lock = asyncio.Lock()


async def init_db() -> None:
    """Create all tables (safe to call every startup — skips existing tables)."""
    global _db_initialized
    if _db_initialized:
        return
    async with _db_init_lock:
        if _db_initialized:
            return
        # Import every model so SQLAlchemy sees them before create_all
        import app.models  # noqa: F401
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            if _is_sqlite:
                res = await conn.execute(text("PRAGMA table_info(resumes)"))
                cols = {row[1] for row in res.fetchall()}
                if "target_role" not in cols:
                    await conn.execute(text("ALTER TABLE resumes ADD COLUMN target_role VARCHAR(255)"))
                if "file_content" not in cols:
                    await conn.execute(text("ALTER TABLE resumes ADD COLUMN file_content BLOB"))
            else:
                await conn.execute(
                    text("ALTER TABLE resumes ADD COLUMN IF NOT EXISTS target_role VARCHAR(255)")
                )
                await conn.execute(
                    text("ALTER TABLE resumes ADD COLUMN IF NOT EXISTS file_content BYTEA")
                )
        _db_initialized = True


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency for providing an async database session per request."""
    if not _db_initialized:
        await init_db()
    async with async_session_maker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
