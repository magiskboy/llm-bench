from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any


class RunStep(str, Enum):
    INIT = "init"
    GENERATE = "generate"
    EVALUATE = "evaluate"
    AGGREGATE = "aggregate"
    DONE = "done"


@dataclass
class LLMEndpoint:
    base_url: str
    model: str
    api_key: str | None = None
    timeout_seconds: int = 120
    extra_headers: dict[str, str] = field(default_factory=dict)


@dataclass
class AdapterContext:
    run_id: str
    workspace_dir: Path
    params: dict[str, Any] = field(default_factory=dict)
    llm_endpoint: LLMEndpoint | None = None


@dataclass
class ArtifactRef:
    name: str
    path: str


@dataclass
class PrimaryMetric:
    key: str
    value: float
    unit: str = "ratio"
    higher_is_better: bool = True


@dataclass
class RunSummary:
    benchmark_type: str
    primary_metrics: list[PrimaryMetric]
    artifacts: list[ArtifactRef] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


class LLMBenchmarkAdapter(ABC):
    """Base contract for all benchmark adapters."""

    benchmark_type: str

    @abstractmethod
    def validate_config(self, ctx: AdapterContext) -> None:
        """Validate adapter-specific configuration from ctx.params."""

    @abstractmethod
    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        """
        Generate prediction artifact.
        For MVP this can return a pre-existing file declared by params.
        """

    @abstractmethod
    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        """Run benchmark evaluator and return raw result artifacts."""

    @abstractmethod
    def aggregate_summary(self, ctx: AdapterContext, eval_artifacts: list[ArtifactRef]) -> RunSummary:
        """Aggregate raw eval artifacts into normalized primary metrics."""

    def run(self, ctx: AdapterContext) -> RunSummary:
        """Default end-to-end flow for RQ worker: generate -> evaluate -> aggregate."""
        self.validate_config(ctx)
        predictions = self.generate_predictions(ctx)
        eval_artifacts = self.evaluate_predictions(ctx, predictions)
        return self.aggregate_summary(ctx, eval_artifacts)
