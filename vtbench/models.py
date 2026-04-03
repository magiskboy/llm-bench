from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, HttpUrl, field_validator

from vtbench.adapters.registry import canonical_benchmark_type


class LLMEndpointBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    base_url: HttpUrl
    model: str = Field(min_length=1, max_length=200)
    api_key: str | None = Field(default=None, max_length=5000)
    timeout_seconds: int = Field(default=120, ge=1, le=3600)
    extra_headers: dict[str, str] = Field(default_factory=dict)


class LLMEndpointCreate(LLMEndpointBase):
    pass


class LLMEndpointUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    base_url: HttpUrl | None = None
    model: str | None = Field(default=None, min_length=1, max_length=200)
    api_key: str | None = Field(default=None, max_length=5000)
    timeout_seconds: int | None = Field(default=None, ge=1, le=3600)
    extra_headers: dict[str, str] | None = None


class LLMEndpointOut(LLMEndpointBase):
    id: UUID
    created_at: datetime
    updated_at: datetime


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


class PipelineRunStartOut(BaseModel):
    run_id: UUID
    rq_job_id: str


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
