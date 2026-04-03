"""Async SQLAlchemy engine URL helpers and schema creation for SQLModel."""

from __future__ import annotations

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine

from lmbench.orm_models import LLMEndpoint, Pipeline, PipelineRun  # noqa: F401 — register tables
from sqlmodel import SQLModel


def async_database_url(url: str) -> str:
    """
    Map a conventional sync-style URL to SQLAlchemy async driver URLs:
    - postgresql://… / postgres://… → postgresql+asyncpg://…
    - sqlite:///… → sqlite+aiosqlite:///…
    """
    u = url.strip()
    if u.startswith("postgresql+asyncpg://"):
        return u
    if u.startswith("postgres://"):
        return u.replace("postgres://", "postgresql+asyncpg://", 1)
    if u.startswith("postgresql://"):
        return u.replace("postgresql://", "postgresql+asyncpg://", 1)
    if u.startswith("sqlite+aiosqlite:///"):
        return u
    if u.startswith("sqlite:///"):
        return u.replace("sqlite:///", "sqlite+aiosqlite:///", 1)
    raise ValueError(
        "Unsupported LMBENCH_DATABASE_URL; use postgresql://… or sqlite:///… "
        "(or async variants postgresql+asyncpg://, sqlite+aiosqlite:///)"
    )


def register_sqlite_pragma(engine: AsyncEngine) -> None:
    """Enable foreign keys for SQLite (required for ON DELETE, etc.)."""

    @event.listens_for(engine.sync_engine, "connect")
    def _fk(dbapi_conn: object, connection_record: object) -> None:  # noqa: ARG001
        dialect = getattr(connection_record, "dialect", None)
        name = getattr(dialect, "name", None) if dialect is not None else None
        if name == "sqlite":
            cursor = dbapi_conn.cursor()  # type: ignore[union-attr]
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()


async def init_schema(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
