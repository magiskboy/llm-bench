"""Declarative parameter schemas for benchmark adapters (API + UI)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal


ParamFieldKind = Literal["text", "number", "integer", "boolean", "file", "json"]


@dataclass(frozen=True)
class ParamFieldSpec:
    """Single pipeline param: maps to a key in `PipelineCreate.params`."""

    key: str
    label: str
    kind: ParamFieldKind
    required: bool = False
    hint: str = ""
    default: Any = None
    placeholder: str | None = None
    min_value: float | None = None
    max_value: float | None = None
    accept: str | None = None


HUMANEVAL_INPUTS = (
    "One HumanEval JSONL on the server: `problem_file` — each line must include task_id, prompt, "
    "entry_point, and test (canonical_solution optional), as in the standard HumanEval release. "
    "The worker splits this into model input vs test harness internally. "
    "Alternatively, older pipelines may still use separate `input_file` + `groundtruth_file`. "
    "The pipeline must have an LLM endpoint: the worker calls the model to generate completions, "
    "then runs the HumanEval evaluator."
)

HUMANEVAL_OUTPUTS = (
    "Outputs: pass@k metrics JSON, plus evaluator artifacts (metrics JSON, results JSONL) under the run workspace."
)

SWEBENCH_INPUTS = (
    "Inputs: `predictions_path` is either the literal `gold` (baseline) or an absolute path to "
    "predictions compatible with SWE-bench. `run_id` is the harness run label (not the VTBench run UUID). "
    "Optional fields tune the SWE-bench evaluation harness."
)

SWEBENCH_OUTPUTS = (
    "Outputs: SWE-bench report JSON (resolved/submitted counts, resolved rate) and harness logs under "
    "the configured report directory."
)


def humaneval_param_fields() -> tuple[ParamFieldSpec, ...]:
    return (
        ParamFieldSpec(
            key="problem_file",
            label="HumanEval dataset (JSONL)",
            kind="file",
            required=True,
            hint="Standard HumanEval JSONL: one object per line with task_id, prompt, entry_point, test (and optional canonical_solution). Upload maps to a server path.",
            placeholder="/data/uploads/…/HumanEval.jsonl",
            accept=".jsonl,.json",
        ),
        ParamFieldSpec(
            key="k",
            label="k values for pass@k",
            kind="json",
            required=False,
            hint="JSON array of integers, e.g. [1, 10, 100]. The worker generates max(k) completions per task. Default [1].",
            default=[1],
            placeholder="[1]",
        ),
        ParamFieldSpec(
            key="temperature",
            label="LLM temperature",
            kind="number",
            required=False,
            hint="Sampling temperature for chat completions (default 0).",
            default=0.0,
            min_value=0.0,
            max_value=2.0,
        ),
        ParamFieldSpec(
            key="max_tokens",
            label="LLM max tokens",
            kind="integer",
            required=False,
            hint="Max completion tokens per call (default 512).",
            default=512,
            min_value=16,
            max_value=32768,
        ),
        ParamFieldSpec(
            key="system_prompt",
            label="System prompt (optional)",
            kind="text",
            required=False,
            hint="Optional system message prepended to chat (e.g. “You are a Python expert”).",
            placeholder="",
        ),
        ParamFieldSpec(
            key="n_workers",
            label="Evaluator workers",
            kind="integer",
            required=False,
            hint="Parallel workers for HumanEval correctness checks (default 4).",
            default=4,
            min_value=1,
            max_value=64,
        ),
        ParamFieldSpec(
            key="timeout",
            label="Per-task timeout (seconds)",
            kind="number",
            required=False,
            hint="Execution timeout passed to the evaluator (default 3.0).",
            default=3.0,
            min_value=0.1,
            max_value=3600.0,
        ),
    )


def swebench_param_fields() -> tuple[ParamFieldSpec, ...]:
    return (
        ParamFieldSpec(
            key="predictions_path",
            label="Predictions path",
            kind="text",
            required=True,
            hint='Use `gold` for baseline, or an absolute path to a predictions file/dir on the worker.',
            placeholder="gold",
        ),
        ParamFieldSpec(
            key="run_id",
            label="SWE-bench harness run id",
            kind="text",
            required=True,
            hint="Arbitrary label for this evaluation (passed to SWE-bench harness). Not the VTBench run UUID.",
            placeholder="my-swe-eval-1",
        ),
        ParamFieldSpec(
            key="dataset_name",
            label="Dataset",
            kind="text",
            required=False,
            hint="HuggingFace dataset id (default SWE-bench/SWE-bench_Lite).",
            default="SWE-bench/SWE-bench_Lite",
            placeholder="SWE-bench/SWE-bench_Lite",
        ),
        ParamFieldSpec(
            key="split",
            label="Split",
            kind="text",
            required=False,
            hint="Dataset split (default test).",
            default="test",
        ),
        ParamFieldSpec(
            key="max_workers",
            label="Max workers",
            kind="integer",
            required=False,
            hint="Parallel evaluation workers (default 1).",
            default=1,
            min_value=1,
            max_value=64,
        ),
        ParamFieldSpec(
            key="timeout",
            label="Instance timeout (seconds)",
            kind="integer",
            required=False,
            hint="Per-instance timeout for harness (default 1800).",
            default=1800,
            min_value=60,
            max_value=86400,
        ),
        ParamFieldSpec(
            key="report_dir",
            label="Report directory",
            kind="text",
            required=False,
            hint="Directory for SWE-bench reports on the worker filesystem (default `.`).",
            default=".",
            placeholder=".",
        ),
        ParamFieldSpec(
            key="force_rebuild",
            label="Force rebuild images",
            kind="boolean",
            required=False,
            hint="Rebuild Docker images even if cached (default false).",
            default=False,
        ),
        ParamFieldSpec(
            key="clean",
            label="Clean containers",
            kind="boolean",
            required=False,
            hint="Remove containers after run (default false).",
            default=False,
        ),
    )


def param_fields_for_benchmark(benchmark_id: str) -> tuple[ParamFieldSpec, ...]:
    if benchmark_id == "humaneval":
        return humaneval_param_fields()
    if benchmark_id == "swebench":
        return swebench_param_fields()
    return ()
