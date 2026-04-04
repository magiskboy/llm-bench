from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any, Callable


class RunStep(str, Enum):
    """
    Pipeline stage. Fine-grained **in-step** progress uses :class:`RunProgress` ``current`` /
    ``total``: those counts are always interpreted **within this step** (not global run %).

    - **INIT** — Optional setup; ``current``/``total`` rarely used (often indeterminate).
    - **VALIDATE** — Config checks; optional counts if validation is multi-part.
    - **GENERATE** — Prediction production: ``current``/``total`` = units completed vs planned
      for *this phase* (e.g. HumanEval tasks/samples answered, LiveBench questions with answers
      appended, SWE-bench instances with patches generated).
    - **EVALUATE** — Scoring / harness: ``current``/``total`` = units evaluated (e.g. samples
      graded, docker instances finished, judgment lines written).
    - **AGGREGATE** — Merging metrics; optional sub-step counts if meaningful.
    - **DONE** — Terminal; omit ``current``/``total`` or set both equal if needed.
    """

    INIT = "init"
    VALIDATE = "validate"
    GENERATE = "generate"
    EVALUATE = "evaluate"
    AGGREGATE = "aggregate"
    DONE = "done"


@dataclass
class RunProgress:
    """
    In-progress signal. ``step`` scopes how to read ``current`` and ``total`` (see :class:`RunStep`).

    **Phase percentage:** when both ``current`` and ``total`` are set and ``total > 0``, use
    :meth:`fraction` or :meth:`percent` for this step’s completion (e.g. generate = share of
    predictions done, evaluate = share of evaluation units done). Omit counts or set only
    ``message`` for indeterminate work inside a step.

    ``unit`` is a short plural label for UIs, e.g. ``"samples"``, ``"questions"``, ``"instances"``.
    """

    step: RunStep
    message: str | None = None
    current: int | None = None
    total: int | None = None
    unit: str | None = None
    detail: dict[str, Any] = field(default_factory=dict)

    @property
    def fraction(self) -> float | None:
        """Completion in ``[0, 1]`` for this ``step``, or ``None`` if not countable."""
        if self.current is None or self.total is None or self.total <= 0:
            return None
        return min(1.0, max(0.0, float(self.current) / float(self.total)))

    @property
    def percent(self) -> float | None:
        """Same as :meth:`fraction` as a 0–100 value, or ``None``."""
        f = self.fraction
        return None if f is None else 100.0 * f


# Invoked synchronously when adapters call ``report_progress``.
ProgressCallback = Callable[[RunProgress], None]
# Zero-arg teardown from ``start_progress_tracking`` (stop pollers / threads).
ProgressTrackingShutdown = Callable[[], None]


@dataclass
class LLMEndpoint:
    base_url: str
    model: str
    api_key: str | None = None
    timeout_seconds: int = 120
    extra_headers: dict[str, str] = field(default_factory=dict)


@dataclass
class AdapterContext:
    """Per-run inputs; optional ``progress`` receives :class:`RunProgress` updates from adapters."""

    run_id: str
    workspace_dir: Path
    params: dict[str, Any] = field(default_factory=dict)
    llm_endpoint: LLMEndpoint | None = None
    progress: ProgressCallback | None = None


def report_progress(
    ctx: AdapterContext,
    step: RunStep,
    *,
    message: str | None = None,
    current: int | None = None,
    total: int | None = None,
    unit: str | None = None,
    detail: dict[str, Any] | None = None,
) -> None:
    """
    No-op when ``ctx.progress`` is unset.

    For **GENERATE** / **EVALUATE**, pass ``current`` and ``total`` when the adapter knows how
    many units exist in that phase so consumers can show per-step percentage via
    :meth:`RunProgress.percent`.
    """
    cb = ctx.progress
    if cb is None:
        return
    cb(
        RunProgress(
            step=step,
            message=message,
            current=current,
            total=total,
            unit=unit,
            detail=dict(detail or {}),
        )
    )


def run_progress_to_public_dict(p: RunProgress) -> dict[str, Any]:
    """JSON-serializable payload for API / DB (``PipelineRun.progress``)."""
    return {
        "step": p.step.value,
        "message": p.message,
        "current": p.current,
        "total": p.total,
        "unit": p.unit,
        "percent": p.percent,
        "detail": dict(p.detail),
    }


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
    def start_progress_tracking(self, ctx: AdapterContext) -> ProgressTrackingShutdown | None:
        """
        Start any benchmark-specific progress mechanism that runs *alongside* the main pipeline
        (e.g. polling JSONL line counts, watching SWE-bench ``report.json`` files, tailing logs).

        Called once at the beginning of :meth:`run`, before :meth:`validate_config`. If this
        starts threads or timers, return a zero-argument shutdown callable; :meth:`run` will
        invoke it in a ``finally`` block. Return ``None`` if only inline :func:`report_progress`
        is used or there is nothing to tear down.

        Must be safe when ``ctx.progress`` is ``None`` (typically no-op).
        """

    @abstractmethod
    def validate_config(self, ctx: AdapterContext) -> None:
        """Validate adapter-specific configuration from ctx.params. May call ``report_progress``."""

    @abstractmethod
    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        """
        Produce predictions (e.g. by calling the LLM) and return the artifact to evaluate.

        When ``ctx.progress`` is set, emit :class:`RunProgress` with ``step=RunStep.GENERATE`` and
        ``current`` / ``total`` for countable prediction work (samples, questions, instances, …)
        so UIs can show **generate-phase** percentage; set ``unit`` to a plural noun.
        """

    @abstractmethod
    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        """
        Run benchmark evaluator and return raw result artifacts.

        When ``ctx.progress`` is set, emit ``step=RunStep.EVALUATE`` with ``current`` / ``total``
        for countable eval work so UIs can show **evaluate-phase** percentage.
        """

    @abstractmethod
    def aggregate_summary(self, ctx: AdapterContext, eval_artifacts: list[ArtifactRef]) -> RunSummary:
        """Aggregate raw eval artifacts into normalized primary metrics."""

    def run(self, ctx: AdapterContext) -> RunSummary:
        """
        Default end-to-end flow for RQ worker: validate → generate → evaluate → aggregate.

        Starts :meth:`start_progress_tracking` first; on exit (success or failure) runs the
        returned shutdown callable if any. Emits coarse :class:`RunProgress` milestones when
        ``ctx.progress`` is set; subclasses add finer updates via :func:`report_progress` and/or
        external tracking from :meth:`start_progress_tracking`.
        """
        shutdown_progress = self.start_progress_tracking(ctx)
        try:
            report_progress(ctx, RunStep.VALIDATE, message="validate_config")
            self.validate_config(ctx)
            report_progress(ctx, RunStep.GENERATE, message="generate_predictions")
            predictions = self.generate_predictions(ctx)
            report_progress(ctx, RunStep.EVALUATE, message="evaluate_predictions")
            eval_artifacts = self.evaluate_predictions(ctx, predictions)
            report_progress(ctx, RunStep.AGGREGATE, message="aggregate_summary")
            summary = self.aggregate_summary(ctx, eval_artifacts)
            report_progress(ctx, RunStep.DONE, message="finished")
            return summary
        finally:
            if shutdown_progress is not None:
                shutdown_progress()
