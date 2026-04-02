from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any
from uuid import UUID

import asyncpg


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class _ConnLike:
    async def fetchrow(self, query: str, *args: Any) -> asyncpg.Record | None: ...

    async def fetch(self, query: str, *args: Any) -> list[asyncpg.Record]: ...

    async def execute(self, query: str, *args: Any) -> str: ...


async def _acquire(conn_or_pool: asyncpg.Pool | _ConnLike) -> asyncpg.Connection:
    if isinstance(conn_or_pool, asyncpg.Pool):
        return await conn_or_pool.acquire()
    return conn_or_pool  # type: ignore[return-value]


async def _release(conn_or_pool: asyncpg.Pool | _ConnLike, conn: asyncpg.Connection) -> None:
    if isinstance(conn_or_pool, asyncpg.Pool):
        await conn_or_pool.release(conn)


async def init_schema(pool: asyncpg.Pool) -> None:
    # Keep schema minimal; migrations can be added later.
    async with pool.acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS llm_endpoints (
              id UUID PRIMARY KEY,
              name TEXT NOT NULL,
              base_url TEXT NOT NULL,
              model TEXT NOT NULL,
              api_key TEXT NULL,
              timeout_seconds INT NOT NULL,
              extra_headers JSONB NOT NULL,
              created_at TIMESTAMPTZ NOT NULL,
              updated_at TIMESTAMPTZ NOT NULL
            );

            CREATE TABLE IF NOT EXISTS pipelines (
              id UUID PRIMARY KEY,
              name TEXT NOT NULL,
              benchmark_type TEXT NOT NULL,
              params JSONB NOT NULL,
              llm_endpoint_id UUID NULL REFERENCES llm_endpoints(id) ON DELETE SET NULL,
              created_at TIMESTAMPTZ NOT NULL,
              updated_at TIMESTAMPTZ NOT NULL
            );

            CREATE TABLE IF NOT EXISTS pipeline_runs (
              id UUID PRIMARY KEY,
              pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
              status TEXT NOT NULL,
              rq_job_id TEXT NULL,
              created_at TIMESTAMPTZ NOT NULL,
              started_at TIMESTAMPTZ NULL,
              finished_at TIMESTAMPTZ NULL,
              error TEXT NULL,
              summary JSONB NULL,
              artifacts JSONB NULL
            );

            CREATE INDEX IF NOT EXISTS idx_pipeline_runs_pipeline_id_created_at
              ON pipeline_runs(pipeline_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_pipeline_runs_created_at
              ON pipeline_runs(created_at DESC);
            """
        )


def _row_to_dict(row: asyncpg.Record) -> dict[str, Any]:
    data = dict(row)
    for k in ("extra_headers", "params", "pipeline_params", "summary", "artifacts"):
        if k in data and isinstance(data[k], str):
            try:
                data[k] = json.loads(data[k])
            except Exception:
                pass
    return data


# --- LLM endpoints ---


async def create_llm_endpoint(
    pool: asyncpg.Pool,
    *,
    id: UUID,
    name: str,
    base_url: str,
    model: str,
    api_key: str | None,
    timeout_seconds: int,
    extra_headers: dict[str, str],
) -> dict[str, Any]:
    now = _utcnow()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO llm_endpoints (id, name, base_url, model, api_key, timeout_seconds, extra_headers, created_at, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
            RETURNING *
            """,
            id,
            name,
            base_url,
            model,
            api_key,
            timeout_seconds,
            json.dumps(extra_headers),
            now,
            now,
        )
        return _row_to_dict(row)


async def list_llm_endpoints(pool: asyncpg.Pool) -> list[dict[str, Any]]:
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT * FROM llm_endpoints ORDER BY created_at DESC")
        return [_row_to_dict(r) for r in rows]


async def get_llm_endpoint(conn_or_pool: asyncpg.Pool | _ConnLike, endpoint_id: UUID) -> dict[str, Any] | None:
    conn = await _acquire(conn_or_pool)
    try:
        row = await conn.fetchrow("SELECT * FROM llm_endpoints WHERE id=$1", endpoint_id)
        return _row_to_dict(row) if row else None
    finally:
        await _release(conn_or_pool, conn)


async def update_llm_endpoint(
    pool: asyncpg.Pool,
    endpoint_id: UUID,
    patch: dict[str, Any],
) -> dict[str, Any] | None:
    if not patch:
        return await get_llm_endpoint(pool, endpoint_id)

    allowed = {"name", "base_url", "model", "api_key", "timeout_seconds", "extra_headers"}
    cols = [k for k in patch.keys() if k in allowed]
    if not cols:
        return await get_llm_endpoint(pool, endpoint_id)

    values: list[Any] = []
    casts: dict[str, str] = {"extra_headers": "::jsonb"}
    for c in cols:
        if c in {"extra_headers"} and patch[c] is not None:
            values.append(json.dumps(patch[c]))
        else:
            values.append(patch[c])
    now = _utcnow()

    sets = ", ".join(f"{c} = ${i+2}{casts.get(c, '')}" for i, c in enumerate(cols))
    sql = f"UPDATE llm_endpoints SET {sets}, updated_at = ${len(cols)+2} WHERE id = $1 RETURNING *"

    async with pool.acquire() as conn:
        row = await conn.fetchrow(sql, endpoint_id, *values, now)
        return _row_to_dict(row) if row else None


async def delete_llm_endpoint(pool: asyncpg.Pool, endpoint_id: UUID) -> bool:
    async with pool.acquire() as conn:
        res = await conn.execute("DELETE FROM llm_endpoints WHERE id=$1", endpoint_id)
        # res like: "DELETE 1"
        return res.split()[-1] == "1"


# --- Pipelines ---


async def create_pipeline(
    pool: asyncpg.Pool,
    *,
    id: UUID,
    name: str,
    benchmark_type: str,
    params: dict[str, Any],
    llm_endpoint_id: UUID | None,
) -> dict[str, Any]:
    now = _utcnow()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO pipelines (id, name, benchmark_type, params, llm_endpoint_id, created_at, updated_at)
            VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7)
            RETURNING *
            """,
            id,
            name,
            benchmark_type,
            json.dumps(params),
            llm_endpoint_id,
            now,
            now,
        )
        return _row_to_dict(row)


async def list_pipelines(pool: asyncpg.Pool) -> list[dict[str, Any]]:
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT * FROM pipelines ORDER BY created_at DESC")
        return [_row_to_dict(r) for r in rows]


async def get_pipeline(pool: asyncpg.Pool, pipeline_id: UUID) -> dict[str, Any] | None:
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM pipelines WHERE id=$1", pipeline_id)
        return _row_to_dict(row) if row else None


async def update_pipeline(pool: asyncpg.Pool, pipeline_id: UUID, patch: dict[str, Any]) -> dict[str, Any] | None:
    if not patch:
        return await get_pipeline(pool, pipeline_id)

    allowed = {"name", "benchmark_type", "params", "llm_endpoint_id"}
    cols = [k for k in patch.keys() if k in allowed]
    if not cols:
        return await get_pipeline(pool, pipeline_id)

    values: list[Any] = []
    casts: dict[str, str] = {"params": "::jsonb"}
    for c in cols:
        if c in {"params"} and patch[c] is not None:
            values.append(json.dumps(patch[c]))
        else:
            values.append(patch[c])
    now = _utcnow()

    sets = ", ".join(f"{c} = ${i+2}{casts.get(c, '')}" for i, c in enumerate(cols))
    sql = f"UPDATE pipelines SET {sets}, updated_at = ${len(cols)+2} WHERE id = $1 RETURNING *"

    async with pool.acquire() as conn:
        row = await conn.fetchrow(sql, pipeline_id, *values, now)
        return _row_to_dict(row) if row else None


async def delete_pipeline(pool: asyncpg.Pool, pipeline_id: UUID) -> bool:
    async with pool.acquire() as conn:
        res = await conn.execute("DELETE FROM pipelines WHERE id=$1", pipeline_id)
        return res.split()[-1] == "1"


# --- Runs ---


async def create_run(pool: asyncpg.Pool, *, id: UUID, pipeline_id: UUID, status: str) -> dict[str, Any]:
    now = _utcnow()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO pipeline_runs (id, pipeline_id, status, created_at)
            VALUES ($1,$2,$3,$4)
            RETURNING *
            """,
            id,
            pipeline_id,
            status,
            now,
        )
        return _row_to_dict(row)


async def set_run_enqueued(
    pool: asyncpg.Pool,
    run_id: UUID,
    *,
    rq_job_id: str,
) -> dict[str, Any] | None:
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            UPDATE pipeline_runs
            SET rq_job_id=$2
            WHERE id=$1
            RETURNING *
            """,
            run_id,
            rq_job_id,
        )
        return _row_to_dict(row) if row else None


async def set_run_running(conn_or_pool: asyncpg.Pool | _ConnLike, run_id: UUID) -> dict[str, Any] | None:
    now = _utcnow()
    conn = await _acquire(conn_or_pool)
    try:
        row = await conn.fetchrow(
            """
            UPDATE pipeline_runs
            SET status='running', started_at=$2
            WHERE id=$1
            RETURNING *
            """,
            run_id,
            now,
        )
        return _row_to_dict(row) if row else None
    finally:
        await _release(conn_or_pool, conn)


async def set_run_finished(
    conn_or_pool: asyncpg.Pool | _ConnLike,
    run_id: UUID,
    *,
    status: str,
    summary: dict[str, Any] | None,
    artifacts: list[dict[str, Any]] | None,
    error: str | None,
) -> dict[str, Any] | None:
    now = _utcnow()
    conn = await _acquire(conn_or_pool)
    try:
        row = await conn.fetchrow(
            """
            UPDATE pipeline_runs
            SET status=$2, finished_at=$3, summary=$4::jsonb, artifacts=$5::jsonb, error=$6
            WHERE id=$1
            RETURNING *
            """,
            run_id,
            status,
            now,
            json.dumps(summary) if summary is not None else None,
            json.dumps(artifacts) if artifacts is not None else None,
            error,
        )
        return _row_to_dict(row) if row else None
    finally:
        await _release(conn_or_pool, conn)


async def get_run(pool: asyncpg.Pool, run_id: UUID) -> dict[str, Any] | None:
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM pipeline_runs WHERE id=$1", run_id)
        return _row_to_dict(row) if row else None


async def list_runs(pool: asyncpg.Pool, *, limit: int = 50) -> list[dict[str, Any]]:
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM pipeline_runs ORDER BY created_at DESC LIMIT $1",
            limit,
        )
        return [_row_to_dict(r) for r in rows]


async def get_run_with_pipeline(conn_or_pool: asyncpg.Pool | _ConnLike, run_id: UUID) -> dict[str, Any] | None:
    conn = await _acquire(conn_or_pool)
    try:
        row = await conn.fetchrow(
            """
            SELECT
              r.*,
              p.benchmark_type AS pipeline_benchmark_type,
              p.params AS pipeline_params,
              p.llm_endpoint_id AS pipeline_llm_endpoint_id
            FROM pipeline_runs r
            JOIN pipelines p ON p.id = r.pipeline_id
            WHERE r.id = $1
            """,
            run_id,
        )
        return _row_to_dict(row) if row else None
    finally:
        await _release(conn_or_pool, conn)


async def get_llm_endpoint_for_pipeline(pool: asyncpg.Pool, pipeline_id: UUID) -> dict[str, Any] | None:
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT e.*
            FROM pipelines p
            JOIN llm_endpoints e ON e.id = p.llm_endpoint_id
            WHERE p.id = $1
            """,
            pipeline_id,
        )
        return _row_to_dict(row) if row else None
