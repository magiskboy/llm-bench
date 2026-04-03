from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import desc, func
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from lmbench.orm_models import LLMEndpoint, Pipeline, PipelineRun


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _endpoint_to_dict(ep: LLMEndpoint) -> dict[str, Any]:
    return {
        "id": ep.id,
        "name": ep.name,
        "base_url": ep.base_url,
        "api_key": ep.api_key,
        "timeout_seconds": ep.timeout_seconds,
        "extra_headers": ep.extra_headers or {},
        "created_at": ep.created_at,
        "updated_at": ep.updated_at,
    }


def _pipeline_to_dict(p: Pipeline, *, locked: bool) -> dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "benchmark_type": p.benchmark_type,
        "model": p.model,
        "params": p.params or {},
        "llm_endpoint_id": p.llm_endpoint_id,
        "created_at": p.created_at,
        "updated_at": p.updated_at,
        "locked": locked,
    }


def _run_to_dict(r: PipelineRun) -> dict[str, Any]:
    return {
        "id": r.id,
        "pipeline_id": r.pipeline_id,
        "status": r.status,
        "rq_job_id": r.rq_job_id,
        "created_at": r.created_at,
        "started_at": r.started_at,
        "finished_at": r.finished_at,
        "error": r.error,
        "summary": r.summary,
        "artifacts": r.artifacts,
        "metadata": r.run_metadata or {},
    }


def _run_join_to_dict(run: PipelineRun, pipe: Pipeline) -> dict[str, Any]:
    d = _run_to_dict(run)
    d["pipeline_benchmark_type"] = pipe.benchmark_type
    d["pipeline_params"] = pipe.params or {}
    d["pipeline_llm_endpoint_id"] = pipe.llm_endpoint_id
    d["pipeline_model"] = pipe.model
    return d


# --- LLM endpoints ---


async def create_llm_endpoint(
    session: AsyncSession,
    *,
    id: UUID,
    name: str,
    base_url: str,
    api_key: str | None,
    timeout_seconds: int,
    extra_headers: dict[str, str],
) -> dict[str, Any]:
    now = _utcnow()
    ep = LLMEndpoint(
        id=id,
        name=name,
        base_url=base_url,
        api_key=api_key,
        timeout_seconds=timeout_seconds,
        extra_headers=extra_headers,
        created_at=now,
        updated_at=now,
    )
    session.add(ep)
    await session.commit()
    await session.refresh(ep)
    return _endpoint_to_dict(ep)


async def list_llm_endpoints(session: AsyncSession) -> list[dict[str, Any]]:
    stmt = select(LLMEndpoint).order_by(desc(LLMEndpoint.created_at))
    result = await session.exec(stmt)
    return [_endpoint_to_dict(r) for r in result.all()]


async def get_llm_endpoint(session: AsyncSession, endpoint_id: UUID) -> dict[str, Any] | None:
    ep = await session.get(LLMEndpoint, endpoint_id)
    return _endpoint_to_dict(ep) if ep else None


async def update_llm_endpoint(
    session: AsyncSession,
    endpoint_id: UUID,
    patch: dict[str, Any],
) -> dict[str, Any] | None:
    ep = await session.get(LLMEndpoint, endpoint_id)
    if not ep:
        return None
    if not patch:
        return _endpoint_to_dict(ep)

    allowed = {"name", "base_url", "api_key", "timeout_seconds", "extra_headers"}
    for k, v in patch.items():
        if k in allowed:
            setattr(ep, k, v)
    ep.updated_at = _utcnow()
    await session.commit()
    await session.refresh(ep)
    return _endpoint_to_dict(ep)


async def delete_llm_endpoint(session: AsyncSession, endpoint_id: UUID) -> bool:
    ep = await session.get(LLMEndpoint, endpoint_id)
    if not ep:
        return False
    await session.delete(ep)
    await session.commit()
    return True


# --- Pipelines ---


async def count_pipeline_runs(session: AsyncSession, pipeline_id: UUID) -> int:
    stmt = select(func.count()).select_from(PipelineRun).where(PipelineRun.pipeline_id == pipeline_id)
    result = await session.exec(stmt)
    n = result.one()
    return int(n)


async def create_pipeline(
    session: AsyncSession,
    *,
    id: UUID,
    name: str,
    benchmark_type: str,
    model: str | None,
    params: dict[str, Any],
    llm_endpoint_id: UUID | None,
) -> dict[str, Any]:
    now = _utcnow()
    p = Pipeline(
        id=id,
        name=name,
        benchmark_type=benchmark_type,
        model=model,
        params=params,
        llm_endpoint_id=llm_endpoint_id,
        created_at=now,
        updated_at=now,
    )
    session.add(p)
    await session.commit()
    await session.refresh(p)
    return _pipeline_to_dict(p, locked=False)


async def list_pipelines(session: AsyncSession) -> list[dict[str, Any]]:
    stmt = (
        select(Pipeline, func.count(PipelineRun.id))
        .outerjoin(PipelineRun, PipelineRun.pipeline_id == Pipeline.id)
        .group_by(Pipeline.id)
        .order_by(desc(Pipeline.created_at))
    )
    result = await session.exec(stmt)
    rows: list[dict[str, Any]] = []
    for p, run_count in result.all():
        rows.append(_pipeline_to_dict(p, locked=run_count > 0))
    return rows


async def get_pipeline(session: AsyncSession, pipeline_id: UUID) -> dict[str, Any] | None:
    p = await session.get(Pipeline, pipeline_id)
    if not p:
        return None
    n = await count_pipeline_runs(session, pipeline_id)
    return _pipeline_to_dict(p, locked=n > 0)


async def update_pipeline(session: AsyncSession, pipeline_id: UUID, patch: dict[str, Any]) -> dict[str, Any] | None:
    p = await session.get(Pipeline, pipeline_id)
    if not p:
        return None
    if not patch:
        n = await count_pipeline_runs(session, pipeline_id)
        return _pipeline_to_dict(p, locked=n > 0)

    allowed = {"name", "benchmark_type", "model", "params", "llm_endpoint_id"}
    for k, v in patch.items():
        if k in allowed:
            setattr(p, k, v)
    p.updated_at = _utcnow()
    await session.commit()
    await session.refresh(p)
    n = await count_pipeline_runs(session, pipeline_id)
    return _pipeline_to_dict(p, locked=n > 0)


async def delete_pipeline(session: AsyncSession, pipeline_id: UUID) -> bool:
    p = await session.get(Pipeline, pipeline_id)
    if not p:
        return False
    await session.delete(p)
    await session.commit()
    return True


# --- Runs ---


async def create_run(
    session: AsyncSession,
    *,
    id: UUID,
    pipeline_id: UUID,
    status: str,
    metadata: dict[str, str] | None = None,
) -> dict[str, Any]:
    now = _utcnow()
    meta = metadata if metadata is not None else {}
    run = PipelineRun(
        id=id,
        pipeline_id=pipeline_id,
        status=status,
        created_at=now,
        run_metadata=meta,
    )
    session.add(run)
    await session.commit()
    await session.refresh(run)
    return _run_to_dict(run)


async def set_run_enqueued(
    session: AsyncSession,
    run_id: UUID,
    *,
    rq_job_id: str,
) -> dict[str, Any] | None:
    run = await session.get(PipelineRun, run_id)
    if not run:
        return None
    run.rq_job_id = rq_job_id
    await session.commit()
    await session.refresh(run)
    return _run_to_dict(run)


async def set_run_running(session: AsyncSession, run_id: UUID) -> dict[str, Any] | None:
    run = await session.get(PipelineRun, run_id)
    if not run:
        return None
    run.status = "running"
    run.started_at = _utcnow()
    await session.commit()
    await session.refresh(run)
    return _run_to_dict(run)


async def set_run_finished(
    session: AsyncSession,
    run_id: UUID,
    *,
    status: str,
    summary: dict[str, Any] | None,
    artifacts: list[dict[str, Any]] | None,
    error: str | None,
) -> dict[str, Any] | None:
    run = await session.get(PipelineRun, run_id)
    if not run:
        return None
    run.status = status
    run.finished_at = _utcnow()
    run.summary = summary
    run.artifacts = artifacts
    run.error = error
    await session.commit()
    await session.refresh(run)
    return _run_to_dict(run)


async def get_run(session: AsyncSession, run_id: UUID) -> dict[str, Any] | None:
    run = await session.get(PipelineRun, run_id)
    return _run_to_dict(run) if run else None


async def list_runs(session: AsyncSession, *, limit: int = 50) -> list[dict[str, Any]]:
    stmt = select(PipelineRun).order_by(desc(PipelineRun.created_at)).limit(limit)
    result = await session.exec(stmt)
    return [_run_to_dict(r) for r in result.all()]


async def get_run_with_pipeline(session: AsyncSession, run_id: UUID) -> dict[str, Any] | None:
    stmt = (
        select(PipelineRun, Pipeline)
        .join(Pipeline, PipelineRun.pipeline_id == Pipeline.id)
        .where(PipelineRun.id == run_id)
    )
    result = await session.exec(stmt)
    first = result.first()
    if not first:
        return None
    run, pipe = first
    return _run_join_to_dict(run, pipe)


async def get_llm_endpoint_for_pipeline(session: AsyncSession, pipeline_id: UUID) -> dict[str, Any] | None:
    stmt = (
        select(LLMEndpoint)
        .join(Pipeline, Pipeline.llm_endpoint_id == LLMEndpoint.id)
        .where(Pipeline.id == pipeline_id)
    )
    result = await session.exec(stmt)
    ep = result.first()
    return _endpoint_to_dict(ep) if ep else None
