from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, HttpUrl, field_validator

from lmbench.adapters.registry import canonical_benchmark_type


class LLMEndpointBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    base_url: HttpUrl
    api_key: str | None = Field(default=None, max_length=5000)
    timeout_seconds: int = Field(default=120, ge=1, le=3600)
    extra_headers: dict[str, str] = Field(default_factory=dict)


class LLMEndpointCreate(LLMEndpointBase):
    pass


class LLMEndpointUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    base_url: HttpUrl | None = None
    api_key: str | None = Field(default=None, max_length=5000)
    timeout_seconds: int | None = Field(default=None, ge=1, le=3600)
    extra_headers: dict[str, str] | None = None


class LLMEndpointOut(LLMEndpointBase):
    id: UUID
    created_at: datetime
    updated_at: datetime


class OpenAIModelRow(BaseModel):
    """Subset of OpenAI `GET /v1/models` item."""

    id: str


class OpenAIModelsListOut(BaseModel):
    """OpenAI-compatible `{"object":"list","data":[...]}` normalized for the UI."""

    data: list[OpenAIModelRow] = Field(default_factory=list)


ParamFieldKind = Literal["text", "number", "integer", "boolean", "file", "json"]


class ParamFieldOut(BaseModel):
    key: str
    label: str
    kind: ParamFieldKind
    required: bool = False
    hint: str = ""
    default: Any | None = None
    placeholder: str | None = None
    min_value: float | None = None
    max_value: float | None = None
    accept: str | None = None


class BenchmarkTypeOut(BaseModel):
    id: str
    label: str
    description: str = ""
    inputs_description: str = ""
    outputs_description: str = ""
    param_fields: list[ParamFieldOut] = Field(default_factory=list)


class UploadOut(BaseModel):
    """Server path to a stored upload (readable by the worker)."""

    path: str


class PipelineBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    benchmark_type: str = Field(min_length=1, max_length=100)
    model: str | None = Field(default=None, max_length=200)
    params: dict[str, Any] = Field(default_factory=dict)
    llm_endpoint_id: UUID | None = None

    @field_validator("benchmark_type")
    @classmethod
    def _normalize_benchmark_type(cls, v: str) -> str:
        return canonical_benchmark_type(v)


class PipelineCreate(PipelineBase):
    pass


class PipelineUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    benchmark_type: str | None = Field(default=None, min_length=1, max_length=100)
    model: str | None = Field(default=None, max_length=200)
    params: dict[str, Any] | None = None
    llm_endpoint_id: UUID | None = None

    @field_validator("benchmark_type")
    @classmethod
    def _normalize_benchmark_type_optional(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return canonical_benchmark_type(v)


class PipelineOut(PipelineBase):
    id: UUID
    created_at: datetime
    updated_at: datetime
    locked: bool = False


class PipelineRunStartOut(BaseModel):
    run_id: UUID
    rq_job_id: str


_MAX_RUN_METADATA_ENTRIES = 64
_MAX_RUN_METADATA_KEY_LEN = 200
_MAX_RUN_METADATA_VALUE_LEN = 4000


class PipelineRunStartIn(BaseModel):
    """Optional key-value labels when enqueueing a run (e.g. server config for comparisons)."""

    metadata: dict[str, str] = Field(default_factory=dict)

    @field_validator("metadata", mode="before")
    @classmethod
    def _normalize_start_metadata(cls, v: Any) -> dict[str, str]:
        if v is None:
            return {}
        if not isinstance(v, dict):
            raise ValueError("metadata must be a JSON object")
        out: dict[str, str] = {}
        for raw_k, raw_v in v.items():
            k = str(raw_k).strip()
            if not k:
                continue
            if len(k) > _MAX_RUN_METADATA_KEY_LEN:
                raise ValueError(f"metadata key too long (max {_MAX_RUN_METADATA_KEY_LEN})")
            val = "" if raw_v is None else str(raw_v)
            if len(val) > _MAX_RUN_METADATA_VALUE_LEN:
                raise ValueError(f"metadata value too long (max {_MAX_RUN_METADATA_VALUE_LEN})")
            out[k] = val
        if len(out) > _MAX_RUN_METADATA_ENTRIES:
            raise ValueError(f"too many metadata entries (max {_MAX_RUN_METADATA_ENTRIES})")
        return out


class RunProgressOut(BaseModel):
    """Normalized snapshot from :class:`~lmbench.adapters.base.RunProgress` (API / DB JSON)."""

    step: str
    message: str | None = None
    current: int | None = None
    total: int | None = None
    unit: str | None = None
    percent: float | None = None
    detail: dict[str, Any] = Field(default_factory=dict)


class PipelineRunOut(BaseModel):
    id: UUID
    pipeline_id: UUID
    status: str
    rq_job_id: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    error: str | None = None
    summary: dict[str, Any] | None = None
    artifacts: list[dict[str, Any]] | None = None
    metadata: dict[str, str] = Field(default_factory=dict)
    progress: RunProgressOut | None = None

    @field_validator("metadata", mode="before")
    @classmethod
    def _coerce_run_metadata(cls, v: Any) -> dict[str, str]:
        if v is None:
            return {}
        if not isinstance(v, dict):
            return {}
        return {str(k): "" if val is None else str(val) for k, val in v.items()}
