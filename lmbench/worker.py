from __future__ import annotations

import asyncio
import json
import traceback
from pathlib import Path
from typing import Any
from uuid import UUID

from redis import Redis

from lmbench.adapters import AdapterContext, LLMEndpoint
from lmbench.adapters.base import RunProgress, run_progress_to_public_dict
from lmbench.adapters.registry import get_adapter
from lmbench.repo import get_run_with_pipeline, get_llm_endpoint, set_run_finished, set_run_running
from lmbench.run_progress_sync import ThrottledRunProgressWriter
from lmbench.settings import settings
from lmbench.utils import close_db, get_session_maker, init_db


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[1]


def _runs_root() -> Path:
    # Allow relative paths (repo-local) or absolute.
    p = Path(settings.runs_dir)
    return p if p.is_absolute() else (_repo_root() / p)


def _redis() -> Redis:
    return Redis.from_url(settings.redis_url)


async def _publish_event(run_id: str, payload: dict[str, Any]) -> None:
    try:
        r = _redis()
        r.publish(f"lmbench:runs:{run_id}", json.dumps(payload))
    except Exception:
        # Events are best-effort; don't fail the job for Pub/Sub issues.
        return


async def _run_pipeline(run_id: str) -> dict[str, Any]:
    await init_db()
    run_uuid = UUID(run_id)
    maker = get_session_maker()
    try:
        async with maker() as session:
            await set_run_running(session, run_uuid)
            await _publish_event(run_id, {"type": "status", "status": "running"})

            row = await get_run_with_pipeline(session, run_uuid)
            if not row:
                raise RuntimeError(f"Run not found: {run_id}")

            benchmark_type = str(row["pipeline_benchmark_type"])
            params = dict(row["pipeline_params"] or {})
            pipeline_llm_endpoint_id = row.get("pipeline_llm_endpoint_id")
            pipeline_model = row.get("pipeline_model")

            llm_endpoint: LLMEndpoint | None = None
            if pipeline_llm_endpoint_id:
                ep = await get_llm_endpoint(session, pipeline_llm_endpoint_id)
                if ep:
                    pm = pipeline_model
                    model_str = str(pm).strip() if pm is not None else ""
                    llm_endpoint = LLMEndpoint(
                        base_url=str(ep["base_url"]),
                        model=model_str,
                        api_key=ep["api_key"],
                        timeout_seconds=int(ep["timeout_seconds"]),
                        extra_headers=dict(ep["extra_headers"] or {}),
                    )

            workspace_dir = _runs_root() / run_id
            workspace_dir.mkdir(parents=True, exist_ok=True)

            progress_writer = ThrottledRunProgressWriter(run_uuid)

            def _on_adapter_progress(p: RunProgress) -> None:
                progress_writer.push(run_progress_to_public_dict(p))

            ctx = AdapterContext(
                run_id=run_id,
                workspace_dir=workspace_dir,
                params=params,
                llm_endpoint=llm_endpoint,
                progress=_on_adapter_progress,
            )

            adapter = get_adapter(benchmark_type, repo_root=_repo_root())
            await _publish_event(run_id, {"type": "status", "status": "evaluating", "benchmark_type": benchmark_type})

            try:
                summary = adapter.run(ctx)
            finally:
                progress_writer.flush()
            summary_dict = {
                "benchmark_type": summary.benchmark_type,
                "primary_metrics": [
                    {
                        "key": m.key,
                        "value": m.value,
                        "unit": m.unit,
                        "higher_is_better": m.higher_is_better,
                    }
                    for m in summary.primary_metrics
                ],
                "metadata": summary.metadata,
            }
            artifacts_list = [{"name": a.name, "path": a.path} for a in summary.artifacts]

            await set_run_finished(
                session,
                run_uuid,
                status="succeeded",
                summary=summary_dict,
                artifacts=artifacts_list,
                error=None,
            )
            await _publish_event(run_id, {"type": "status", "status": "succeeded"})

            return {"run_id": run_id, "status": "succeeded"}
    except Exception as e:
        tb = traceback.format_exc()
        try:
            async with maker() as session:
                await set_run_finished(
                    session,
                    run_uuid,
                    status="failed",
                    summary=None,
                    artifacts=None,
                    error=f"{e}\n{tb}",
                )
        finally:
            await _publish_event(run_id, {"type": "status", "status": "failed", "error": str(e)})
        raise
    finally:
        await close_db()


def run_pipeline_job(run_id: str) -> dict[str, Any]:
    """
    RQ entrypoint. Keep this sync: RQ workers execute regular callables.
    """
    return asyncio.run(_run_pipeline(run_id))
