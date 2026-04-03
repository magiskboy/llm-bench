from __future__ import annotations

import json
from pathlib import Path

from lmbench.adapters.base import (
    AdapterContext,
    ArtifactRef,
    LLMBenchmarkAdapter,
    PrimaryMetric,
    RunSummary,
)


class SWEBenchAdapter(LLMBenchmarkAdapter):
    benchmark_type = "swebench"

    def __init__(self, repo_root: Path):
        self.repo_root = repo_root

    def validate_config(self, ctx: AdapterContext) -> None:
        predictions_path = ctx.params.get("predictions_path")
        if not predictions_path:
            raise ValueError("swebench requires 'predictions_path' in params")
        if predictions_path != "gold" and not Path(predictions_path).exists():
            raise ValueError(f"predictions_path not found: {predictions_path}")
        if not ctx.params.get("run_id"):
            raise ValueError("swebench requires 'run_id' in params")

    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        # MVP: predictions are pre-generated and passed in params.
        return ArtifactRef(name="predictions", path=str(ctx.params["predictions_path"]))

    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        from swebench.harness.run_evaluation import main as run_evaluation_main

        dataset_name = ctx.params.get("dataset_name", "SWE-bench/SWE-bench_Lite")
        split = ctx.params.get("split", "test")
        instance_ids = ctx.params.get("instance_ids")
        max_workers = int(ctx.params.get("max_workers", 1))
        force_rebuild = bool(ctx.params.get("force_rebuild", False))
        cache_level = str(ctx.params.get("cache_level", "env"))
        clean = bool(ctx.params.get("clean", False))
        open_file_limit = int(ctx.params.get("open_file_limit", 4096))
        run_id = str(ctx.params["run_id"])
        timeout = int(ctx.params.get("timeout", 1800))
        namespace = ctx.params.get("namespace", "swebench")
        rewrite_reports = bool(ctx.params.get("rewrite_reports", False))
        modal = bool(ctx.params.get("modal", False))
        instance_image_tag = str(ctx.params.get("instance_image_tag", "latest"))
        env_image_tag = str(ctx.params.get("env_image_tag", "latest"))
        report_dir = str(ctx.params.get("report_dir", "."))

        report_file = run_evaluation_main(
            dataset_name=dataset_name,
            split=split,
            instance_ids=instance_ids,
            predictions_path=predictions.path,
            max_workers=max_workers,
            force_rebuild=force_rebuild,
            cache_level=cache_level,
            clean=clean,
            open_file_limit=open_file_limit,
            run_id=run_id,
            timeout=timeout,
            namespace=namespace,
            rewrite_reports=rewrite_reports,
            modal=modal,
            instance_image_tag=instance_image_tag,
            env_image_tag=env_image_tag,
            report_dir=report_dir,
        )
        return [ArtifactRef(name="eval_report", path=str(report_file))]

    def aggregate_summary(self, ctx: AdapterContext, eval_artifacts: list[ArtifactRef]) -> RunSummary:
        report_artifact = next(x for x in eval_artifacts if x.name == "eval_report")
        report = json.loads(Path(report_artifact.path).read_text())

        submitted = float(report.get("submitted_instances", 0))
        resolved = float(report.get("resolved_instances", 0))
        resolved_rate = (resolved / submitted) if submitted > 0 else 0.0

        metrics = [
            PrimaryMetric(key="resolved_rate", value=resolved_rate, unit="ratio", higher_is_better=True),
            PrimaryMetric(key="resolved_instances", value=resolved, unit="count", higher_is_better=True),
            PrimaryMetric(key="submitted_instances", value=submitted, unit="count", higher_is_better=True),
        ]
        return RunSummary(
            benchmark_type=self.benchmark_type,
            primary_metrics=metrics,
            artifacts=eval_artifacts,
            metadata={"run_id": ctx.run_id},
        )
