from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from lmbench.adapters.base import (
    AdapterContext,
    ArtifactRef,
    LLMBenchmarkAdapter,
    PrimaryMetric,
    ProgressTrackingShutdown,
    RunSummary,
)
from lmbench.adapters.openai_chat import chat_completion_text


def _to_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "y", "on"}
    return bool(value)


def _normalize_instance_ids(value: Any) -> list[str] | None:
    if value is None:
        return None
    if isinstance(value, str):
        parts = [x.strip() for x in value.replace(",", " ").split() if x.strip()]
        return parts or None
    if isinstance(value, list):
        out = [str(x).strip() for x in value if str(x).strip()]
        return out or None
    raise ValueError("swebench 'instance_ids' must be a string or a list of strings")


def _normalize_namespace(value: Any) -> str | None:
    if value is None:
        return "swebench"
    text = str(value).strip()
    if text.lower() == "none":
        return None
    return text or "swebench"


def _validate_predictions_file(path: Path) -> None:
    if not path.exists():
        raise ValueError(f"predictions_path not found: {path}")
    if path.suffix not in {".json", ".jsonl"}:
        raise ValueError("swebench predictions_path must be .json/.jsonl, or literal 'gold'")
    if path.suffix == ".jsonl":
        checked = 0
        with path.open("r", encoding="utf-8") as fp:
            for line in fp:
                if not line.strip():
                    continue
                row = json.loads(line)
                if not isinstance(row, dict):
                    raise ValueError("swebench predictions jsonl rows must be objects")
                for key in ("instance_id", "model_patch", "model_name_or_path"):
                    if key not in row:
                        raise ValueError(f"swebench prediction row missing required key {key!r}")
                checked += 1
                if checked >= 3:
                    break
        if checked == 0:
            raise ValueError("swebench predictions jsonl is empty")


def _resolve_predictions_path(params: dict[str, Any]) -> str:
    raw = params.get("predictions_path")
    if raw is None:
        # Backward-compat: old locked pipelines may not store this key.
        return "gold"
    text = str(raw).strip()
    return text or "gold"


class SWEBenchAdapter(LLMBenchmarkAdapter):
    benchmark_type = "swebench"

    def __init__(self, repo_root: Path):
        self.repo_root = repo_root

    def start_progress_tracking(self, ctx: AdapterContext) -> ProgressTrackingShutdown | None:
        return None

    def validate_config(self, ctx: AdapterContext) -> None:
        generate_with_llm = _to_bool(ctx.params.get("generate_predictions_with_llm", False))
        if not ctx.params.get("run_id"):
            ctx.params["run_id"] = ctx.run_id
        if not ctx.params.get("run_id"):
            raise ValueError("swebench requires 'run_id' in params")

        namespace = _normalize_namespace(ctx.params.get("namespace", "swebench"))
        force_rebuild = _to_bool(ctx.params.get("force_rebuild", False))
        if force_rebuild and namespace is not None:
            raise ValueError("swebench: force_rebuild=true requires namespace=none")

        if _to_bool(ctx.params.get("modal", False)):
            raise ValueError("swebench modal mode is not supported in this adapter yet")
        dataset_name = str(ctx.params.get("dataset_name", "SWE-bench/SWE-bench_Lite"))
        split = str(ctx.params.get("split", "test"))
        if dataset_name == "SWE-bench/SWE-bench_Multimodal" and split == "test":
            raise ValueError("swebench local evaluation does not support SWE-bench_Multimodal test split")

        _normalize_instance_ids(ctx.params.get("instance_ids"))

        if generate_with_llm:
            if ctx.llm_endpoint is None:
                raise ValueError("swebench generate_predictions_with_llm requires a pipeline LLM endpoint")
            return

        predictions_path = _resolve_predictions_path(ctx.params)
        ctx.params["predictions_path"] = predictions_path
        if predictions_path != "gold":
            _validate_predictions_file(Path(predictions_path))

    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        generate_with_llm = _to_bool(ctx.params.get("generate_predictions_with_llm", False))
        if not generate_with_llm:
            # MVP eval-only path: predictions are pre-generated and passed in params.
            return ArtifactRef(name="predictions", path=_resolve_predictions_path(ctx.params))

        ep = ctx.llm_endpoint
        assert ep is not None
        from swebench.harness.utils import load_swebench_dataset

        dataset_name = str(ctx.params.get("dataset_name", "SWE-bench/SWE-bench_Lite"))
        split = str(ctx.params.get("split", "test"))
        instance_ids = _normalize_instance_ids(ctx.params.get("instance_ids"))
        max_instances = int(ctx.params.get("max_instances", 5))
        if max_instances <= 0:
            raise ValueError("swebench max_instances must be > 0")

        dataset = load_swebench_dataset(dataset_name, split, instance_ids)
        rows = []
        for instance in dataset[:max_instances]:
            instance_id = str(instance["instance_id"])
            problem_statement = str(instance.get("problem_statement", ""))
            repo = str(instance.get("repo", ""))
            base_commit = str(instance.get("base_commit", ""))
            user_message = (
                "You are fixing a GitHub issue in a software repository.\n"
                f"Repository: {repo}\n"
                f"Base commit: {base_commit}\n"
                f"Instance ID: {instance_id}\n\n"
                "Issue description:\n"
                f"{problem_statement}\n\n"
                "Return ONLY a valid unified diff patch in git format. No explanation."
            )
            model_patch = chat_completion_text(ep, user_message=user_message, params=ctx.params)
            rows.append(
                {
                    "instance_id": instance_id,
                    "model_name_or_path": ep.model,
                    "model_patch": model_patch,
                }
            )

        if not rows:
            raise ValueError("swebench generated 0 predictions")
        out_path = ctx.workspace_dir / "swebench.predictions.jsonl"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8") as fp:
            for row in rows:
                fp.write(json.dumps(row, ensure_ascii=False) + "\n")
        return ArtifactRef(name="predictions", path=str(out_path.resolve()))

    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        from swebench.harness.run_evaluation import main as run_evaluation_main

        dataset_name = str(ctx.params.get("dataset_name", "SWE-bench/SWE-bench_Lite"))
        split = str(ctx.params.get("split", "test"))
        instance_ids = _normalize_instance_ids(ctx.params.get("instance_ids"))
        max_workers = int(ctx.params.get("max_workers", 1))
        force_rebuild = _to_bool(ctx.params.get("force_rebuild", False))
        cache_level = str(ctx.params.get("cache_level", "env"))
        clean = _to_bool(ctx.params.get("clean", False))
        open_file_limit = int(ctx.params.get("open_file_limit", 4096))
        run_id = str(ctx.params["run_id"])
        timeout = int(ctx.params.get("timeout", 1800))
        namespace = _normalize_namespace(ctx.params.get("namespace", "swebench"))
        rewrite_reports = _to_bool(ctx.params.get("rewrite_reports", False))
        modal = _to_bool(ctx.params.get("modal", False))
        instance_image_tag = str(ctx.params.get("instance_image_tag", "latest"))
        env_image_tag = str(ctx.params.get("env_image_tag", "latest"))
        report_dir = str(ctx.params.get("report_dir", str(ctx.workspace_dir)))

        prev_cwd = Path.cwd()
        ctx.workspace_dir.mkdir(parents=True, exist_ok=True)
        try:
            os.chdir(ctx.workspace_dir)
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
        finally:
            os.chdir(prev_cwd)

        if report_file is None:
            raise ValueError("swebench evaluation did not produce a local report file")

        report_path = Path(report_file)
        if not report_path.is_absolute():
            report_path = (ctx.workspace_dir / report_path).resolve()
        return [ArtifactRef(name="eval_report", path=str(report_path))]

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
            metadata={
                "lmbench_run_id": ctx.run_id,
                "swebench_run_id": str(ctx.params.get("run_id", ctx.run_id)),
            },
        )
