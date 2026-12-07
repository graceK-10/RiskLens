from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_db

router = APIRouter()


class HealthResponse(BaseModel):
    """Health check response schema."""

    status: str
    service: str
    environment: str


class DatabaseHealthResponse(BaseModel):
    """Database connectivity health response schema."""

    status: str
    database: str


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return service health metadata for readiness checks."""
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        environment=settings.app_env,
    )


@router.get("/health/db", response_model=DatabaseHealthResponse)
async def database_health_check(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DatabaseHealthResponse:
    """Verify live PostgreSQL connectivity via a lightweight SELECT 1 query."""
    try:
        await db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connection failed.",
        ) from exc

    return DatabaseHealthResponse(status="ok", database="connected")
