from collections.abc import AsyncGenerator
from functools import lru_cache

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


@lru_cache
def get_engine() -> AsyncEngine | None:
    """Create and cache the async SQLAlchemy engine when DATABASE_URL is configured."""
    database_url = get_settings().normalized_database_url
    if not database_url:
        return None

    # Disable prepared statements for PgBouncer / Supabase transaction pooler compatibility.
    connect_args = {"prepare_threshold": None} if database_url.startswith("postgresql") else {}
    return create_async_engine(
        database_url,
        pool_pre_ping=True,
        connect_args=connect_args,
    )


@lru_cache
def get_session_factory() -> async_sessionmaker[AsyncSession] | None:
    """Create and cache the async session factory."""
    engine = get_engine()
    if engine is None:
        return None
    return async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async database session or fail fast with HTTP 503 if unconfigured."""
    session_factory = get_session_factory()
    if session_factory is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not configured (DATABASE_URL is missing).",
        )
    async with session_factory() as session:
        yield session
