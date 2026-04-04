from __future__ import annotations

import glob
import json
import threading
from pathlib import Path
from typing import Any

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

from livebench.common import (
    LIVE_BENCH_DATA_SUPER_PATH,
    LIVE_BENCH_RELEASES,
    filter_questions,
    get_categories_tasks,
    load_questions,
    load_questions_jsonl,
    load_test_cases_jsonl,
)
from livebench.model import get_model_config
from livebench.model.api_model_config import ModelConfig


def _to_bool(value: Any, default: bool = False) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "y", "on"}
    return bool(value)


def _as_list(value: Any, default: list[str]) -> list[str]:
    if value is None:
        return list(default)
    if isinstance(value, str):
        parts = [x.strip() for x in value.replace(",", " ").split() if x.strip()]
        return parts or list(default)
    if isinstance(value, list):
        out = [str(x).strip() for x in value if str(x).strip()]
        return out or list(default)
    raise ValueError("Expected a string or list of strings")


def _subset_release_set(release_option: str) -> set[str]:
    if release_option not in LIVE_BENCH_RELEASES:
        raise ValueError(f"Invalid livebench release option: {release_option}")
    return {r for r in LIVE_BENCH_RELEASES if r <= release_option}


def _count_nonempty_jsonl_lines(path: Path) -> int:
    """Aligned with LiveBench / HumanEval “non-empty line” semantics."""
    if not path.is_file():
        return 0
    n = 0
    with path.open("r", encoding="utf-8") as fp:
        for line in fp:
            if any(not x.isspace() for x in line):
                n += 1
    return n


class LiveBenchAdapter(LLMBenchmarkAdapter):
    benchmark_type = "livebench"

    def __init__(self, repo_root: Path):
        self.repo_root = repo_root
        self._progress_poll_lock = threading.Lock()
        self._progress_poll_spec: dict[str, Any] | None = None

    def start_progress_tracking(self, ctx: AdapterContext) -> ProgressTrackingShutdown | None:
        if ctx.progress is None:
            return None

        stop = threading.Event()

        def _poll_loop() -> None:
            while not stop.wait(0.25):
                with self._progress_poll_lock:
                    spec = self._progress_poll_spec
                if not spec or not spec.get("active"):
                    continue
                paths = [Path(p) for p in spec.get("paths", [])]
                line_sum = sum(_count_nonempty_jsonl_lines(p) for p in paths)
                total = spec.get("total")
                step = spec.get("step")
                if step is None or not isinstance(step, RunStep):
                    continue
                message = spec.get("message") or ""
                unit = spec.get("unit") or "questions"
                detail = dict(spec.get("detail") or {})
                if total is None:
                    report_progress(
                        ctx,
                        step,
                        message=message,
                        current=line_sum,
                        total=None,
                        unit=unit,
                        detail=detail,
                    )
                else:
                    t_int = int(total)
                    cur = min(line_sum, t_int)
                    report_progress(
                        ctx,
                        step,
                        message=message,
                        current=cur,
                        total=t_int,
                        unit=unit,
                        detail=detail,
                    )

        thread = threading.Thread(target=_poll_loop, name="lmbench-livebench-progress", daemon=True)
        thread.start()

        def _shutdown() -> None:
            stop.set()
            thread.join(timeout=3.0)

        return _shutdown

    def _model_identity(self, ctx: AdapterContext) -> tuple[str, str]:
        if ctx.llm_endpoint is None:
            raise ValueError("livebench requires a pipeline LLM endpoint")
        model_name = str(ctx.llm_endpoint.model).strip()
        if not model_name:
            raise ValueError("livebench requires a non-empty pipeline model")
        display_name = model_name.lower()
        return model_name, display_name

    def _resolve_model_config(self, model_name: str) -> ModelConfig:
        """
        Resolve LiveBench model config with a safe fallback.

        Some packaged distributions may miss `model/model_configs`, which causes
        `get_model_config()` to raise FileNotFoundError. In that case we create a
        minimal local-model config and rely on `api_dict['api_base']`.
        """
        try:
            return get_model_config(model_name)
        except FileNotFoundError:
            return ModelConfig(
                display_name=model_name.lower(),
                api_name={"local": model_name},
                aliases=[],
                api_kwargs={},
            )

    def _question_source(self, ctx: AdapterContext) -> str:
        source = str(ctx.params.get("question_source", "huggingface")).strip().lower()
        if source not in {"huggingface", "jsonl"}:
            raise ValueError("livebench question_source must be 'huggingface' or 'jsonl'")
        return source

    def _collect_questions(self, ctx: AdapterContext, for_generation: bool) -> list[dict[str, Any]]:
        source = self._question_source(ctx)
        release = str(ctx.params.get("livebench_release_option", "2024-11-25"))
        release_set = _subset_release_set(release)
        question_ids = _as_list(ctx.params.get("question_ids"), default=[]) or None
        question_begin = ctx.params.get("question_begin")
        question_end = ctx.params.get("question_end")
        question_begin = int(question_begin) if question_begin is not None else None
        question_end = int(question_end) if question_end is not None else None

        model_name, model_display_name = self._model_identity(ctx)
        _ = model_name

        all_questions: list[dict[str, Any]] = []

        if source == "huggingface":
            bench_names = _as_list(ctx.params.get("bench_name"), default=["live_bench"])
            for bench_name in bench_names:
                categories, tasks = get_categories_tasks(bench_name)
                for category_name, task_names in tasks.items():
                    for task_name in task_names:
                        questions = load_questions(
                            categories[category_name],
                            release_set,
                            release,
                            task_name,
                            question_ids,
                        )
                        questions = questions[question_begin:question_end]
                        task_full_name = f"{LIVE_BENCH_DATA_SUPER_PATH}/{category_name}/{task_name}"
                        answer_file = (
                            ctx.workspace_dir
                            / "data"
                            / task_full_name
                            / "model_answer"
                            / f"{model_display_name}.jsonl"
                        )
                        if for_generation:
                            questions = filter_questions(
                                questions,
                                str(answer_file),
                                resume=_to_bool(ctx.params.get("resume"), False),
                                retry_failures=_to_bool(ctx.params.get("retry_failures"), False),
                            )
                        for q in questions:
                            q["answer_file"] = str(answer_file)
                            q["_answer_dir"] = str(answer_file.parent)
                            q["_output_file"] = str(
                                ctx.workspace_dir
                                / "data"
                                / task_full_name
                                / "model_judgment"
                                / "ground_truth_judgment.jsonl"
                            )
                        all_questions.extend(questions)
            return all_questions

        question_files = _as_list(ctx.params.get("question_files"), default=[])
        if not question_files:
            bench_names = _as_list(ctx.params.get("bench_name"), default=[])
            for bench_name in bench_names:
                base = self.repo_root / "data" / bench_name
                exact = base / "question.jsonl"
                if exact.exists():
                    question_files.append(str(exact))
                else:
                    question_files.extend(glob.glob(str(base / "**" / "question.jsonl"), recursive=True))
        if not question_files:
            raise ValueError("livebench jsonl mode requires question_files or bench_name with local data")

        for question_file in question_files:
            question_path = Path(question_file)
            if not question_path.exists():
                raise ValueError(f"question_file not found: {question_path}")
            questions = load_questions_jsonl(str(question_path), release_set, release, question_ids)
            questions = load_test_cases_jsonl(str(question_path), questions)
            questions = questions[question_begin:question_end]

            bench_name_for_file = str(question_path.parent).replace(str(self.repo_root / "data") + "/", "")
            answer_file = (
                ctx.workspace_dir / "data" / bench_name_for_file / "model_answer" / f"{model_display_name}.jsonl"
            )
            if for_generation:
                questions = filter_questions(
                    questions,
                    str(answer_file),
                    resume=_to_bool(ctx.params.get("resume"), False),
                    retry_failures=_to_bool(ctx.params.get("retry_failures"), False),
                )
            for q in questions:
                q["answer_file"] = str(answer_file)
                q["_answer_dir"] = str(answer_file.parent)
                q["_output_file"] = str(
                    ctx.workspace_dir / "data" / bench_name_for_file / "model_judgment" / "ground_truth_judgment.jsonl"
                )
            all_questions.extend(questions)
        return all_questions

    def validate_config(self, ctx: AdapterContext) -> None:
        if ctx.llm_endpoint is None:
            raise ValueError("livebench requires an LLM endpoint")
        self._question_source(ctx)
        release = str(ctx.params.get("livebench_release_option", "2024-11-25"))
        if release not in LIVE_BENCH_RELEASES:
            raise ValueError(f"livebench_release_option must be one of {sorted(LIVE_BENCH_RELEASES)}")
        self._model_identity(ctx)

    def generate_predictions(self, ctx: AdapterContext) -> ArtifactRef:
        from livebench.gen_api_answer import run_questions

        model_name, model_display_name = self._model_identity(ctx)
        model_config = self._resolve_model_config(model_name)
        questions = self._collect_questions(ctx, for_generation=True)
        if not questions:
            manifest_path = ctx.workspace_dir / "livebench.answers.manifest.json"
            manifest_path.write_text(json.dumps({"model": model_display_name, "answer_files": []}, indent=2))
            return ArtifactRef(name="predictions", path=str(manifest_path.resolve()))

        api_dict: dict[str, str] = {"api_base": str(ctx.llm_endpoint.base_url)}
        if ctx.llm_endpoint.api_key:
            api_dict["api_key"] = ctx.llm_endpoint.api_key

        answer_paths = sorted({str(Path(q["answer_file"])) for q in questions})
        total_q = len(questions)
        with self._progress_poll_lock:
            self._progress_poll_spec = {
                "active": True,
                "step": RunStep.GENERATE,
                "total": total_q,
                "paths": answer_paths,
                "message": "LiveBench: generating model answers",
                "unit": "questions",
                "detail": {"benchmark": "livebench", "phase": "generate"},
            }
        generate_ok = False
        try:
            run_questions(
                parallel=int(ctx.params.get("parallel_requests", 1)),
                questions=questions,
                model_config=model_config,
                num_choices=int(ctx.params.get("num_choices", 1)),
                max_tokens=int(ctx.params.get("max_tokens", 4096)),
                answer_file=None,
                stream=_to_bool(ctx.params.get("stream"), False),
                force_temperature=(
                    float(ctx.params["force_temperature"])
                    if ctx.params.get("force_temperature") is not None
                    else None
                ),
                model_provider_override=ctx.params.get("model_provider_override"),
                model_display_name_override=model_display_name,
                api_dict=api_dict,
            )
            generate_ok = True
        finally:
            with self._progress_poll_lock:
                if self._progress_poll_spec is not None:
                    self._progress_poll_spec["active"] = False
        if generate_ok:
            report_progress(
                ctx,
                RunStep.GENERATE,
                message="LiveBench: model answers complete",
                current=total_q,
                total=total_q,
                unit="questions",
                detail={"benchmark": "livebench", "phase": "generate"},
            )

        answer_files = sorted({q["answer_file"] for q in questions})
        manifest_path = ctx.workspace_dir / "livebench.answers.manifest.json"
        manifest_path.write_text(
            json.dumps({"model": model_display_name, "answer_files": answer_files}, indent=2),
            encoding="utf-8",
        )
        return ArtifactRef(name="predictions", path=str(manifest_path.resolve()))

    def evaluate_predictions(self, ctx: AdapterContext, predictions: ArtifactRef) -> list[ArtifactRef]:
        from livebench.gen_ground_truth_judgment import gen_judgments

        model_name, model_display_name = self._model_identity(ctx)
        _ = model_name
        questions = self._collect_questions(ctx, for_generation=False)
        if not questions:
            out = ctx.workspace_dir / "livebench.judgments.manifest.json"
            out.write_text(json.dumps({"judgment_files": []}, indent=2), encoding="utf-8")
            return [ArtifactRef(name="judgments", path=str(out.resolve()))]

        answer_files = sorted({q["answer_file"] for q in questions})
        merged_answers: dict[str, Any] = {}
        for answer_file in answer_files:
            p = Path(answer_file)
            if not p.exists():
                continue
            with p.open("r", encoding="utf-8") as fp:
                for line in fp:
                    line = line.strip()
                    if not line:
                        continue
                    obj = json.loads(line)
                    qid = obj.get("question_id")
                    if qid is None:
                        continue
                    merged_answers[str(qid)] = obj
        all_model_answers: dict[str, dict[str, Any]] = {model_display_name: merged_answers}

        judgment_paths = sorted({str(Path(q["_output_file"])) for q in questions})
        total_j = len(questions)
        with self._progress_poll_lock:
            self._progress_poll_spec = {
                "active": True,
                "step": RunStep.EVALUATE,
                "total": total_j,
                "paths": judgment_paths,
                "message": "LiveBench: ground-truth judging",
                "unit": "questions",
                "detail": {"benchmark": "livebench", "phase": "evaluate"},
            }
        evaluate_ok = False
        try:
            gen_judgments(
                parallel=int(ctx.params.get("parallel_grading", 1)),
                questions=questions,
                output_file=None,
                model_answers=all_model_answers,
                model_list=[model_display_name],
                remove_existing_file=_to_bool(ctx.params.get("remove_existing_judgment_file"), False),
                bench_name=str(ctx.params.get("bench_name", "live_bench")),
                debug=_to_bool(ctx.params.get("debug"), False),
                ignore_missing_answers=_to_bool(ctx.params.get("ignore_missing_answers"), False),
                resume=_to_bool(ctx.params.get("resume_grading", False) or ctx.params.get("resume", False)),
                only_incorrect=_to_bool(ctx.params.get("only_incorrect"), False),
            )
            evaluate_ok = True
        finally:
            with self._progress_poll_lock:
                if self._progress_poll_spec is not None:
                    self._progress_poll_spec["active"] = False
        if evaluate_ok:
            report_progress(
                ctx,
                RunStep.EVALUATE,
                message="LiveBench: judging complete",
                current=total_j,
                total=total_j,
                unit="questions",
                detail={"benchmark": "livebench", "phase": "evaluate"},
            )

        judgment_files = sorted({q["_output_file"] for q in questions})
        manifest_path = ctx.workspace_dir / "livebench.judgments.manifest.json"
        manifest_path.write_text(json.dumps({"judgment_files": judgment_files}, indent=2), encoding="utf-8")
        return [
            ArtifactRef(name="predictions_manifest", path=predictions.path),
            ArtifactRef(name="judgments_manifest", path=str(manifest_path.resolve())),
        ]

    def aggregate_summary(self, ctx: AdapterContext, eval_artifacts: list[ArtifactRef]) -> RunSummary:
        manifest = next(x for x in eval_artifacts if x.name == "judgments_manifest")
        data = json.loads(Path(manifest.path).read_text(encoding="utf-8"))
        judgment_files: list[str] = data.get("judgment_files", [])

        scores: list[float] = []
        by_category: dict[str, list[float]] = {}
        rows = 0
        for jf in judgment_files:
            p = Path(jf)
            if not p.exists():
                continue
            with p.open("r", encoding="utf-8") as fp:
                for line in fp:
                    line = line.strip()
                    if not line:
                        continue
                    obj = json.loads(line)
                    score = float(obj.get("score", 0))
                    category = str(obj.get("category", "unknown"))
                    scores.append(score)
                    by_category.setdefault(category, []).append(score)
                    rows += 1

        def mean(vals: list[float]) -> float:
            return sum(vals) / len(vals) if vals else 0.0

        metrics = [PrimaryMetric(key="overall_score_mean", value=mean(scores), unit="ratio", higher_is_better=True)]
        for category in sorted(by_category.keys()):
            metrics.append(
                PrimaryMetric(
                    key=f"{category}_score_mean",
                    value=mean(by_category[category]),
                    unit="ratio",
                    higher_is_better=True,
                )
            )

        return RunSummary(
            benchmark_type=self.benchmark_type,
            primary_metrics=metrics,
            artifacts=eval_artifacts,
            metadata={"rows": rows, "judgment_files": judgment_files},
        )
