from __future__ import annotations

import json
import re
from pathlib import Path

from lmbench.adapters.base import (
    AdapterContext,
    ArtifactRef,
    LLMBenchmarkAdapter,
    PrimaryMetric,
    ProgressTrackingShutdown,
    RunStep,
    RunSummary,
    report_progress,
)
from lmbench.adapters.openai_chat import chat_completion_text
from lmbench.benchmarks.human_eval.data import write_jsonl
from lmbench.benchmarks.human_eval.evaluation import evaluate_functional_correctness

# Match demo_he.py chat path: steer the model to emit executable body only.
_DEFAULT_COMPLETION_USER_SUFFIX = (
    "\n\nReturn ONLY the Python code to complete the function body. No explanation."
)


def _extract_completion_code(raw: str) -> str:
    """
    Strip markdown fences; keep body the evaluator will append to HumanEval `prompt`.

    re.split("```", s) yields [text_before_first_fence, inside_fence_1, between, inside_fence_2, ...].
    The prose *before* the opening ``` must NOT be treated as code (that was causing all failures).
    """
    text = raw.strip()
    if "```" not in text:
        return text
    parts = re.split(r"```", text)
    # Odd indices are fenced bodies; even indices are outside (often natural language).
    for i in range(1, len(parts), 2):
        b = parts[i].strip()
        if not b:
            continue
        lines = b.split("\n")
        if lines and lines[0].strip().lower() in {"python", "py", "python3"}:
            b = "\n".join(lines[1:])
        return b.strip()
    return text


def _read_jsonl_objects(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open(encoding="utf-8") as fp:
        for line in fp:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return rows


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fp:
        for r in rows:
            fp.write(json.dumps(r, ensure_ascii=False) + "\n")


def _maybe_migrate_legacy_problem_file(ctx: AdapterContext) -> None:
    """
    Primary path: a single HumanEval JSONL in `problem_file` (standard task_id/prompt/entry_point/test rows).
    Split into input_file + groundtruth_file under the run workspace so the LLM generation path works.

    If `input_file` and `groundtruth_file` are already set (e.g. older two-file pipelines), skip.
    """
    if ctx.params.get("input_file") and ctx.params.get("groundtruth_file"):
        return
    legacy = ctx.params.get("problem_file")
    if not legacy:
        return
    p = Path(legacy)
    if not p.exists():
        return
    rows = _read_jsonl_objects(p)
    input_rows: list[dict] = []
    gt_rows: list[dict] = []
    for r in rows:
        tid = r.get("task_id")
        if not tid:
            raise ValueError("problem_file: each line must include task_id")
        for key in ("prompt", "test", "entry_point"):
            if key not in r:
                raise ValueError(f"problem_file: row {tid!r} missing {key!r}")
        input_rows.append(
            {"task_id": tid, "prompt": r["prompt"], "entry_point": r["entry_point"]}
        )
        gt: dict = {"task_id": tid, "test": r["test"]}
        if "canonical_solution" in r:
            gt["canonical_solution"] = r["canonical_solution"]
        gt_rows.append(gt)

    ws = ctx.workspace_dir
    inp_path = ws / "humaneval.legacy.input.jsonl"
    gt_path = ws / "humaneval.legacy.groundtruth.jsonl"
    _write_jsonl(inp_path, input_rows)
    _write_jsonl(gt_path, gt_rows)
    ctx.params["input_file"] = str(inp_path.resolve())
    ctx.params["groundtruth_file"] = str(gt_path.resolve())


def _merge_input_and_groundtruth(input_rows: list[dict], gt_rows: list[dict]) -> dict[str, dict]:
    """Merge JSONL rows by `task_id`; merged row must contain HumanEval keys for evaluation."""
    gt_by_id = {r["task_id"]: r for r in gt_rows if "task_id" in r}
    merged: dict[str, dict] = {}
    for row in input_rows:
        tid = row.get("task_id")
        if not tid:
            raise ValueError("Each input line must include task_id")
        if tid not in gt_by_id:
            raise ValueError(f"No groundtruth row for task_id={tid!r}")
        m = {**row, **gt_by_id[tid]}
        for key in ("prompt", "test", "entry_point"):
            if key not in m:
                raise ValueError(f"Merged problem {tid!r} missing required key {key!r}")
        merged[tid] = m
    if not merged:
        raise ValueError("input_file has no rows")
    return merged


class HumanEvalAdapter(LLMBenchmarkAdapter):
    benchmark_type = "humaneval"

    def __init__(self, repo_root: Path):
        self.repo_root = repo_root

    def start_progress_tracking(self, ctx: AdapterContext) -> ProgressTrackingShutdown | None:
        return None

    def validate_config(self, ctx: AdapterContext) -> None:
        if ctx.llm_endpoint is None:
            raise ValueError("humaneval requires a pipeline LLM endpoint to generate completions")

        _maybe_migrate_legacy_problem_file(ctx)

        inp = ctx.params.get("input_file")
        gt = ctx.params.get("groundtruth_file")
        pf = ctx.params.get("problem_file")
        if isinstance(pf, str) and pf.strip() and not inp:
            pfp = Path(pf.strip())
            if not pfp.exists():
                raise ValueError(f"problem_file not found: {pfp}")

        if not inp:
            raise ValueError(
                "humaneval requires 'problem_file' (single standard HumanEval JSONL) or both "
                "'input_file' and 'groundtruth_file' in params."
            )
        if not gt:
            raise ValueError(
                "humaneval requires 'groundtruth_file' when using split inputs, or 'problem_file' "
                "for a single HumanEval JSONL."
            )
        p_in = Path(inp)
        p_gt = Path(gt)
        if not p_in.exists():
            raise ValueError(f"input_file not found: {p_in}")
        if not p_gt.exists():
            raise ValueError(f"groundtruth_file not found: {p_gt}")

        input_rows = _read_jsonl_objects(p_in)
        gt_rows = _read_jsonl_objects(p_gt)
        _merge_input_and_groundtruth(input_rows, gt_rows)

    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        ep = ctx.llm_endpoint
        assert ep is not None

        p_in = Path(ctx.params["input_file"])
        p_gt = Path(ctx.params["groundtruth_file"])
        merged_map = _merge_input_and_groundtruth(_read_jsonl_objects(p_in), _read_jsonl_objects(p_gt))

        merged_path = ctx.workspace_dir / "humaneval.merged_problems.jsonl"
        merged_path.parent.mkdir(parents=True, exist_ok=True)
        write_jsonl(str(merged_path), merged_map.values())

        ks_raw = ctx.params.get("k", [1])
        if not isinstance(ks_raw, list) or not ks_raw:
            ks_raw = [1]
        k_ints = [int(x) for x in ks_raw]
        samples_per_task = max(k_ints)

        sample_path = ctx.workspace_dir / "humaneval.samples.jsonl"
        sample_rows: list[dict] = []

        task_ids = sorted(merged_map.keys())
        suffix = ctx.params.get("completion_user_suffix")
        if not isinstance(suffix, str):
            suffix = _DEFAULT_COMPLETION_USER_SUFFIX
        elif not suffix.strip():
            suffix = _DEFAULT_COMPLETION_USER_SUFFIX

        total_completions = len(task_ids) * samples_per_task
        done_completions = 0
        for task_id in task_ids:
            problem = merged_map[task_id]
            prompt = str(problem["prompt"])
            user_message = prompt + suffix
            for _ in range(samples_per_task):
                raw = chat_completion_text(ep, user_message=user_message, params=ctx.params)
                completion = _extract_completion_code(raw)
                sample_rows.append({"task_id": task_id, "completion": completion})
                done_completions += 1
                report_progress(
                    ctx,
                    RunStep.GENERATE,
                    message="generating completions",
                    current=done_completions,
                    total=total_completions,
                    unit="completions",
                )

        with sample_path.open("w", encoding="utf-8") as fp:
            for row in sample_rows:
                fp.write(json.dumps(row, ensure_ascii=False) + "\n")

        ctx.params["_eval_problem_file"] = str(merged_path.resolve())
        return ArtifactRef(name="predictions", path=str(sample_path.resolve()))

    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        ks_raw = ctx.params.get("k", [1])
        if not isinstance(ks_raw, list) or not ks_raw:
            ks_raw = [1]
        ks = [int(x) for x in ks_raw]
        n_workers = int(ctx.params.get("n_workers", 4))
        timeout = float(ctx.params.get("timeout", 3.0))
        problem_file = ctx.params.get("_eval_problem_file")
        if not problem_file:
            raise RuntimeError("humaneval: missing merged problem file (generate_predictions did not run?)")

        _phase_labels = {
            "submit": "scheduling evaluations",
            "run": "running test suites",
            "write": "writing results",
        }

        def _on_eval_phase(phase: str, cur: int, tot: int) -> None:
            report_progress(
                ctx,
                RunStep.EVALUATE,
                message=_phase_labels.get(phase, phase),
                current=cur,
                total=tot,
                unit="samples",
                detail={"phase": phase},
            )

        pass_at_k = evaluate_functional_correctness(
            sample_file=predictions.path,
            k=ks,
            n_workers=n_workers,
            timeout=timeout,
            problem_file=str(problem_file),
            on_phase_progress=_on_eval_phase if ctx.progress else None,
        )

        metrics_path = ctx.workspace_dir / f"{ctx.run_id}.humaneval.metrics.json"
        metrics_path.write_text(json.dumps(pass_at_k, indent=2))

        return [
            ArtifactRef(name="eval_metrics", path=str(metrics_path)),
            ArtifactRef(name="eval_results_jsonl", path=f"{predictions.path}_results.jsonl"),
        ]

    def aggregate_summary(self, ctx: AdapterContext, eval_artifacts: list[ArtifactRef]) -> RunSummary:
        metrics_artifact = next(x for x in eval_artifacts if x.name == "eval_metrics")
        data = json.loads(Path(metrics_artifact.path).read_text(encoding="utf-8"))

        metrics = []
        for key, value in data.items():
            metrics.append(PrimaryMetric(key=key, value=float(value), unit="ratio", higher_is_better=True))

        return RunSummary(
            benchmark_type=self.benchmark_type,
            primary_metrics=metrics,
            artifacts=eval_artifacts,
            metadata={"run_id": ctx.run_id},
        )
