"""SQLModel table definitions (ORM). API Pydantic models live in lmbench.models."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import JSON, Column, DateTime, Index, Text
from sqlmodel import Field, SQLModel


class LLMEndpoint(SQLModel, table=True):
    __tablename__ = "llm_endpoints"

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    name: str = Field(max_length=200)
    base_url: str
    api_key: str | None = Field(default=None, max_length=5000)
    timeout_seconds: int = Field(ge=1, le=3600)
    extra_headers: dict[str, str] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    updated_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))


class Pipeline(SQLModel, table=True):
    __tablename__ = "pipelines"

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    name: str = Field(max_length=200)
    benchmark_type: str = Field(max_length=100)
    """Inference model id (OpenAI-compatible `model` parameter). Set per pipeline, not on the endpoint."""
    model: str | None = Field(default=None, max_length=200)
    params: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    llm_endpoint_id: UUID | None = Field(
        default=None,
        foreign_key="llm_endpoints.id",
        ondelete="SET NULL",
    )
    created_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    updated_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))


class PipelineRun(SQLModel, table=True):
    __tablename__ = "pipeline_runs"

    __table_args__ = (
        Index("idx_pipeline_runs_pipeline_id_created_at", "pipeline_id", "created_at"),
        Index("idx_pipeline_runs_created_at", "created_at"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    pipeline_id: UUID = Field(foreign_key="pipelines.id", ondelete="CASCADE")
    status: str
    rq_job_id: str | None = Field(default=None)
    created_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    started_at: datetime | None = Field(default=None, sa_column=Column(DateTime(timezone=True), nullable=True))
    finished_at: datetime | None = Field(default=None, sa_column=Column(DateTime(timezone=True), nullable=True))
    error: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    summary: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    artifacts: list[dict[str, Any]] | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    # Latest in-run progress snapshot; cleared when the run finishes.
    progress: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    # "metadata" is reserved on SQLModel/SQLAlchemy; map Python name to DB column "metadata".
    run_metadata: dict[str, str] = Field(
        default_factory=dict,
        sa_column=Column("metadata", JSON, nullable=False),
    )
