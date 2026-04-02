from __future__ import annotations

import json
import sys
from pathlib import Path

from vtbench.adapters.base import (
    AdapterContext,
    ArtifactRef,
    LLMBenchmarkAdapter,
    PrimaryMetric,
    RunSummary,
)


class HumanEvalAdapter(LLMBenchmarkAdapter):
    benchmark_type = "humaneval"

    def __init__(self, repo_root: Path):
        self.repo_root = repo_root
        self.humaneval_root = repo_root / "vtbench" / "benchmarks" / "human-eval"

    def validate_config(self, ctx: AdapterContext) -> None:
        sample_file = ctx.params.get("sample_file")
        problem_file = ctx.params.get("problem_file")
        if not sample_file:
            raise ValueError("humaneval requires 'sample_file' in params")
        if not problem_file:
            raise ValueError("humaneval requires 'problem_file' in params")
        if not Path(sample_file).exists():
            raise ValueError(f"sample_file not found: {sample_file}")
        if not Path(problem_file).exists():
            raise ValueError(f"problem_file not found: {problem_file}")

    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        # MVP: predictions are pre-generated and passed in params.
        sample_file = Path(ctx.params["sample_file"]).resolve()
        return ArtifactRef(name="predictions", path=str(sample_file))

    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        if str(self.humaneval_root) not in sys.path:
            sys.path.insert(0, str(self.humaneval_root))

        from human_eval.evaluation import evaluate_functional_correctness

        ks = ctx.params.get("k", [1, 10, 100])
        n_workers = int(ctx.params.get("n_workers", 4))
        timeout = float(ctx.params.get("timeout", 3.0))
        problem_file = str(ctx.params["problem_file"])

        pass_at_k = evaluate_functional_correctness(
            sample_file=predictions.path,
            k=ks,
            n_workers=n_workers,
            timeout=timeout,
            problem_file=problem_file,
        )

        metrics_path = ctx.workspace_dir / f"{ctx.run_id}.humaneval.metrics.json"
        metrics_path.write_text(json.dumps(pass_at_k, indent=2))

        return [
            ArtifactRef(name="eval_metrics", path=str(metrics_path)),
            ArtifactRef(name="eval_results_jsonl", path=f"{predictions.path}_results.jsonl"),
        ]

    def aggregate_summary(self, ctx: AdapterContext, eval_artifacts: list[ArtifactRef]) -> RunSummary:
        metrics_artifact = next(x for x in eval_artifacts if x.name == "eval_metrics")
        data = json.loads(Path(metrics_artifact.path).read_text())

        metrics = []
        for key, value in data.items():
            metrics.append(PrimaryMetric(key=key, value=float(value), unit="ratio", higher_is_better=True))

        return RunSummary(
            benchmark_type=self.benchmark_type,
            primary_metrics=metrics,
            artifacts=eval_artifacts,
            metadata={"run_id": ctx.run_id},
        )
