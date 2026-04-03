from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Body, Depends, File, HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlmodel.ext.asyncio.session import AsyncSession

from lmbench.adapters.registry import canonical_benchmark_type, list_benchmark_types
from lmbench.models import (
    BenchmarkTypeOut,
    LLMEndpointCreate,
    LLMEndpointOut,
    LLMEndpointUpdate,
    OpenAIModelRow,
    OpenAIModelsListOut,
    ParamFieldOut,
    PipelineCreate,
    PipelineOut,
    PipelineRunOut,
    PipelineRunStartIn,
    PipelineRunStartOut,
    PipelineUpdate,
    UploadOut,
)
from lmbench.settings import settings
from lmbench.queue import get_queue
from lmbench.repo import (
    create_llm_endpoint,
    create_pipeline,
    create_run,
    delete_llm_endpoint,
    delete_pipeline,
    get_llm_endpoint,
    get_pipeline,
    get_run,
    list_llm_endpoints,
    list_pipelines,
    list_runs,
    set_run_enqueued,
    update_llm_endpoint,
    update_pipeline,
)
from lmbench.utils import get_session

router = APIRouter()

_MAX_UPLOAD_BYTES = 50 * 1024 * 1024

@router.get("/")
def api():
    return "api"


# --- Benchmark types ---


@router.get("/benchmark-types", response_model=list[BenchmarkTypeOut])
async def list_benchmark_types_api() -> Any:
    out: list[BenchmarkTypeOut] = []
    for t in list_benchmark_types():
        out.append(
            BenchmarkTypeOut(
                id=t.id,
                label=t.label,
                description=t.description,
                inputs_description=t.inputs_description,
                outputs_description=t.outputs_description,
                param_fields=[ParamFieldOut.model_validate(asdict(pf)) for pf in t.param_fields],
            )
        )
    return out


@router.post("/uploads", response_model=UploadOut, status_code=status.HTTP_201_CREATED)
async def upload_file_api(file: UploadFile = File(...)) -> Any:
    raw = await file.read()
    if len(raw) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50MB)")
    dest_dir = Path(settings.upload_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    suffix = Path(file.filename or "upload").suffix
    if len(suffix) > 32:
        suffix = ""
    name = f"{uuid4().hex}{suffix}"
    dest = dest_dir / name
    dest.write_bytes(raw)
    return UploadOut(path=str(dest.resolve()))


# --- LLM Endpoints ---


@router.post("/llm-endpoints", response_model=LLMEndpointOut, status_code=status.HTTP_201_CREATED)
async def create_llm_endpoint_api(
    body: LLMEndpointCreate,
    session: AsyncSession = Depends(get_session),
) -> Any:
    row = await create_llm_endpoint(
        session,
        id=uuid4(),
        name=body.name,
        base_url=str(body.base_url).rstrip("/"),
        api_key=body.api_key,
        timeout_seconds=body.timeout_seconds,
        extra_headers=body.extra_headers,
    )
    return row


@router.get("/llm-endpoints", response_model=list[LLMEndpointOut])
async def list_llm_endpoints_api(session: AsyncSession = Depends(get_session)) -> Any:
    return await list_llm_endpoints(session)


@router.get("/llm-endpoints/{endpoint_id}", response_model=LLMEndpointOut)
async def get_llm_endpoint_api(
    endpoint_id: UUID,
    session: AsyncSession = Depends(get_session),
) -> Any:
    row = await get_llm_endpoint(session, endpoint_id)
    if not row:
        raise HTTPException(status_code=404, detail="LLM endpoint not found")
    return row


@router.put("/llm-endpoints/{endpoint_id}", response_model=LLMEndpointOut)
async def replace_llm_endpoint_api(
    endpoint_id: UUID,
    body: LLMEndpointCreate,
    session: AsyncSession = Depends(get_session),
) -> Any:
    existing = await get_llm_endpoint(session, endpoint_id)
    if not existing:
        raise HTTPException(status_code=404, detail="LLM endpoint not found")
    row = await update_llm_endpoint(
        session,
        endpoint_id,
        {
            "name": body.name,
            "base_url": str(body.base_url).rstrip("/"),
            "api_key": body.api_key,
            "timeout_seconds": body.timeout_seconds,
            "extra_headers": body.extra_headers,
        },
    )
    return row


@router.patch("/llm-endpoints/{endpoint_id}", response_model=LLMEndpointOut)
async def patch_llm_endpoint_api(
    endpoint_id: UUID,
    body: LLMEndpointUpdate,
    session: AsyncSession = Depends(get_session),
) -> Any:
    patch: dict[str, Any] = body.model_dump(exclude_unset=True)
    if "base_url" in patch and patch["base_url"] is not None:
        patch["base_url"] = str(patch["base_url"]).rstrip("/")
    row = await update_llm_endpoint(session, endpoint_id, patch)
    if not row:
        raise HTTPException(status_code=404, detail="LLM endpoint not found")
    return row


@router.delete("/llm-endpoints/{endpoint_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_llm_endpoint_api(
    endpoint_id: UUID,
    session: AsyncSession = Depends(get_session),
) -> Response:
    ok = await delete_llm_endpoint(session, endpoint_id)
    if not ok:
        raise HTTPException(status_code=404, detail="LLM endpoint not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/llm-endpoints/{endpoint_id}/models", response_model=OpenAIModelsListOut)
async def list_llm_endpoint_models_api(
    endpoint_id: UUID,
    session: AsyncSession = Depends(get_session),
) -> Any:
    """
    Proxies OpenAI-compatible `GET {base_url}/models` using the stored endpoint credentials.
    Expects `base_url` to include the `/v1` prefix when required by the provider.
    """
    row = await get_llm_endpoint(session, endpoint_id)
    if not row:
        raise HTTPException(status_code=404, detail="LLM endpoint not found")
    base = str(row["base_url"]).rstrip("/")
    url = f"{base}/models"
    headers: dict[str, str] = {str(k): str(v) for k, v in (row.get("extra_headers") or {}).items()}
    api_key = row.get("api_key")
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.get(url, headers=headers)
            r.raise_for_status()
            payload = r.json()
    except httpx.HTTPStatusError as e:
        raise HTTPException(
            status_code=502,
            detail=f"Upstream models request failed: HTTP {e.response.status_code}",
        ) from e
    except (httpx.RequestError, ValueError, TypeError) as e:
        raise HTTPException(status_code=502, detail=f"Upstream models request failed: {e}") from e

    data_raw = payload.get("data") if isinstance(payload, dict) else None
    out: list[OpenAIModelRow] = []
    if isinstance(data_raw, list):
        for item in data_raw:
            if isinstance(item, dict):
                mid = item.get("id")
                if isinstance(mid, str) and mid.strip():
                    out.append(OpenAIModelRow(id=mid.strip()))
    out.sort(key=lambda x: x.id.lower())
    return OpenAIModelsListOut(data=out)


# --- Pipelines ---


def _truthy_param(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        return v.strip().lower() in {"1", "true", "yes", "y", "on"}
    return bool(v)


def _pipeline_requires_llm_and_model(benchmark_type: str, params: dict[str, Any]) -> bool:
    b = canonical_benchmark_type(benchmark_type)
    if b in {"humaneval", "livebench"}:
        return True
    if b == "swebench":
        return _truthy_param(params.get("generate_predictions_with_llm", False))
    return False


def _validate_pipeline_constraints(
    *,
    benchmark_type: str,
    params: dict[str, Any],
    llm_endpoint_id: UUID | None,
    model: str | None,
) -> None:
    if not _pipeline_requires_llm_and_model(benchmark_type, params):
        return
    if llm_endpoint_id is None:
        raise HTTPException(
            status_code=400,
            detail="This benchmark requires an LLM endpoint (llm_endpoint_id).",
        )
    if model is None or not str(model).strip():
        raise HTTPException(
            status_code=400,
            detail="This benchmark requires a non-empty pipeline model.",
        )


def _normalize_pipeline_model(model: str | None) -> str | None:
    if model is None:
        return None
    s = str(model).strip()
    return s if s else None


@router.post("/pipelines", response_model=PipelineOut, status_code=status.HTTP_201_CREATED)
async def create_pipeline_api(
    body: PipelineCreate,
    session: AsyncSession = Depends(get_session),
) -> Any:
    params = body.params or {}
    _validate_pipeline_constraints(
        benchmark_type=body.benchmark_type,
        params=params,
        llm_endpoint_id=body.llm_endpoint_id,
        model=body.model,
    )
    if body.llm_endpoint_id:
        endpoint = await get_llm_endpoint(session, body.llm_endpoint_id)
        if not endpoint:
            raise HTTPException(status_code=400, detail="Referenced llm_endpoint_id does not exist")
    row = await create_pipeline(
        session,
        id=uuid4(),
        name=body.name,
        benchmark_type=body.benchmark_type,
        model=_normalize_pipeline_model(body.model),
        params=body.params,
        llm_endpoint_id=body.llm_endpoint_id,
    )
    return row


@router.get("/pipelines", response_model=list[PipelineOut])
async def list_pipelines_api(session: AsyncSession = Depends(get_session)) -> Any:
    return await list_pipelines(session)


@router.get("/pipelines/{pipeline_id}", response_model=PipelineOut)
async def get_pipeline_api(
    pipeline_id: UUID,
    session: AsyncSession = Depends(get_session),
) -> Any:
    row = await get_pipeline(session, pipeline_id)
    if not row:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return row


@router.put("/pipelines/{pipeline_id}", response_model=PipelineOut)
async def replace_pipeline_api(
    pipeline_id: UUID,
    body: PipelineCreate,
    session: AsyncSession = Depends(get_session),
) -> Any:
    params = body.params or {}
    _validate_pipeline_constraints(
        benchmark_type=body.benchmark_type,
        params=params,
        llm_endpoint_id=body.llm_endpoint_id,
        model=body.model,
    )
    existing = await get_pipeline(session, pipeline_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    if existing.get("locked"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Pipeline has been run at least once and cannot be modified.",
        )
    if body.llm_endpoint_id:
        endpoint = await get_llm_endpoint(session, body.llm_endpoint_id)
        if not endpoint:
            raise HTTPException(status_code=400, detail="Referenced llm_endpoint_id does not exist")
    row = await update_pipeline(
        session,
        pipeline_id,
        {
            "name": body.name,
            "benchmark_type": body.benchmark_type,
            "model": _normalize_pipeline_model(body.model),
            "params": body.params,
            "llm_endpoint_id": body.llm_endpoint_id,
        },
    )
    return row


@router.patch("/pipelines/{pipeline_id}", response_model=PipelineOut)
async def patch_pipeline_api(
    pipeline_id: UUID,
    body: PipelineUpdate,
    session: AsyncSession = Depends(get_session),
) -> Any:
    existing = await get_pipeline(session, pipeline_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    patch: dict[str, Any] = body.model_dump(exclude_unset=True)
    if existing.get("locked") and patch:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Pipeline has been run at least once and cannot be modified.",
        )
    if "llm_endpoint_id" in patch and patch["llm_endpoint_id"] is not None:
        endpoint = await get_llm_endpoint(session, patch["llm_endpoint_id"])
        if not endpoint:
            raise HTTPException(status_code=400, detail="Referenced llm_endpoint_id does not exist")

    merged_bt = str(patch["benchmark_type"]) if "benchmark_type" in patch else str(existing["benchmark_type"])
    merged_params: dict[str, Any] = (
        patch["params"] if "params" in patch and patch["params"] is not None else dict(existing.get("params") or {})
    )
    merged_llm = patch["llm_endpoint_id"] if "llm_endpoint_id" in patch else existing.get("llm_endpoint_id")
    merged_model = _normalize_pipeline_model(patch["model"]) if "model" in patch else existing.get("model")

    _validate_pipeline_constraints(
        benchmark_type=merged_bt,
        params=merged_params,
        llm_endpoint_id=merged_llm,
        model=merged_model if isinstance(merged_model, str) or merged_model is None else str(merged_model),
    )

    patch_out = dict(patch)
    if "model" in patch_out:
        patch_out["model"] = _normalize_pipeline_model(patch_out["model"])

    row = await update_pipeline(session, pipeline_id, patch_out)
    if not row:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return row


@router.delete("/pipelines/{pipeline_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pipeline_api(
    pipeline_id: UUID,
    session: AsyncSession = Depends(get_session),
) -> Response:
    ok = await delete_pipeline(session, pipeline_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Runs ---


@router.post(
    "/pipelines/{pipeline_id}/runs",
    response_model=PipelineRunStartOut,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_pipeline_run_api(
    pipeline_id: UUID,
    body: PipelineRunStartIn = Body(default=PipelineRunStartIn()),
    session: AsyncSession = Depends(get_session),
) -> Any:
    pipeline = await get_pipeline(session, pipeline_id)
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")

    run_id = uuid4()
    await create_run(
        session,
        id=run_id,
        pipeline_id=pipeline_id,
        status="queued",
        metadata=body.metadata,
    )

    q = get_queue("lmbench")
    job = q.enqueue(
        "lmbench.worker.run_pipeline_job",
        run_id=str(run_id),
        job_timeout=60 * 60,
        result_ttl=60 * 60,
        failure_ttl=24 * 60 * 60,
    )

    await set_run_enqueued(session, run_id, rq_job_id=str(job.id))
    return {"run_id": run_id, "rq_job_id": str(job.id)}


@router.get("/runs", response_model=list[PipelineRunOut])
async def list_runs_api(
    limit: int = 50,
    session: AsyncSession = Depends(get_session),
) -> Any:
    if limit < 1 or limit > 200:
        raise HTTPException(status_code=400, detail="limit must be between 1 and 200")
    return await list_runs(session, limit=limit)


@router.get("/runs/{run_id}", response_model=PipelineRunOut)
async def get_run_api(
    run_id: UUID,
    session: AsyncSession = Depends(get_session),
) -> Any:
    row = await get_run(session, run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found")
    return row


def _artifact_path_allowed(resolved: Path) -> bool:
    """Only serve files under configured runs or upload dirs (defense in depth)."""
    try:
        runs_root = Path(settings.runs_dir).resolve()
        uploads_root = Path(settings.upload_dir).resolve()
    except OSError:
        return False
    try:
        resolved.relative_to(runs_root)
        return True
    except ValueError:
        pass
    try:
        resolved.relative_to(uploads_root)
        return True
    except ValueError:
        pass
    return False


@router.get("/runs/{run_id}/artifacts/{artifact_index}")
async def download_run_artifact_api(
    run_id: UUID,
    artifact_index: int,
    session: AsyncSession = Depends(get_session),
) -> Any:
    if artifact_index < 0:
        raise HTTPException(status_code=400, detail="Invalid artifact index")
    row = await get_run(session, run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found")
    artifacts = row.get("artifacts")
    if not isinstance(artifacts, list) or artifact_index >= len(artifacts):
        raise HTTPException(status_code=404, detail="Artifact not found")
    item = artifacts[artifact_index]
    if not isinstance(item, dict):
        raise HTTPException(status_code=404, detail="Artifact not found")
    raw_path = item.get("path")
    if not isinstance(raw_path, str) or not raw_path.strip():
        raise HTTPException(status_code=404, detail="Artifact path missing")
    try:
        resolved = Path(raw_path).resolve()
    except OSError as e:
        raise HTTPException(status_code=404, detail="Artifact path invalid") from e
    if not _artifact_path_allowed(resolved):
        raise HTTPException(status_code=403, detail="Artifact path not allowed")
    if not resolved.is_file():
        raise HTTPException(status_code=404, detail="Artifact file not found on server")
    name = item.get("name")
    suffix = resolved.suffix
    if isinstance(name, str) and name.strip():
        safe = "".join(c for c in name.strip() if c not in '<>:"/\\|?*')[:120]
        download_name = f"{safe}{suffix}" if safe else resolved.name
    else:
        download_name = resolved.name
    return FileResponse(
        path=str(resolved),
        filename=download_name,
        media_type="application/octet-stream",
    )