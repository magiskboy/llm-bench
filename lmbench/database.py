"""Async SQLAlchemy engine URL helpers and schema creation for SQLModel."""

from __future__ import annotations

from sqlalchemy import event, inspect, text
from sqlalchemy.engine import Connection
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


def _migrate_sync(sync_conn: Connection) -> None:
    """
    Lightweight migrations for deployments without Alembic.

    - Adds `pipelines.model` when missing (model moved from llm_endpoints to pipelines).
    - Copies legacy `llm_endpoints.model` into `pipelines.model` then drops the old column.
    """
    insp = inspect(sync_conn)
    dialect = sync_conn.dialect.name

    if insp.has_table("pipelines"):
        pipe_cols = {c["name"] for c in insp.get_columns("pipelines")}
        if "model" not in pipe_cols:
            sync_conn.execute(text("ALTER TABLE pipelines ADD COLUMN model VARCHAR(200)"))

    if insp.has_table("pipelines") and insp.has_table("llm_endpoints"):
        ep_cols = {c["name"] for c in insp.get_columns("llm_endpoints")}
        if "model" in ep_cols:
            sync_conn.execute(
                text(
                    """
                    UPDATE pipelines
                    SET model = (
                        SELECT e.model FROM llm_endpoints AS e WHERE e.id = pipelines.llm_endpoint_id
                    )
                    WHERE llm_endpoint_id IS NOT NULL
                      AND (model IS NULL OR model = '')
                    """
                )
            )

    if insp.has_table("llm_endpoints"):
        ep_cols = {c["name"] for c in insp.get_columns("llm_endpoints")}
        if "model" in ep_cols:
            try:
                if dialect == "postgresql":
                    sync_conn.execute(text("ALTER TABLE llm_endpoints DROP COLUMN IF EXISTS model"))
                else:
                    sync_conn.execute(text("ALTER TABLE llm_endpoints DROP COLUMN model"))
            except Exception:
                pass

    if insp.has_table("pipeline_runs"):
        run_cols = {c["name"] for c in insp.get_columns("pipeline_runs")}
        if "progress" not in run_cols:
            if dialect == "postgresql":
                sync_conn.execute(text("ALTER TABLE pipeline_runs ADD COLUMN progress JSONB"))
            else:
                sync_conn.execute(text("ALTER TABLE pipeline_runs ADD COLUMN progress JSON"))


async def init_schema(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
        await conn.run_sync(_migrate_sync)
