from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from lmbench.adapters.base import LLMBenchmarkAdapter
from lmbench.adapters.humaneval_adapter import HumanEvalAdapter
from lmbench.adapters.param_specs import (
    HUMANEVAL_INPUTS,
    HUMANEVAL_OUTPUTS,
    LIVEBENCH_INPUTS,
    LIVEBENCH_OUTPUTS,
    SWEBENCH_INPUTS,
    SWEBENCH_OUTPUTS,
    ParamFieldSpec,
    humaneval_param_fields,
    livebench_param_fields,
    swebench_param_fields,
)
from lmbench.adapters.swebench_adapter import SWEBenchAdapter
from lmbench.adapters.livebench_adapter import LiveBenchAdapter


@dataclass(frozen=True)
class BenchmarkTypeInfo:
    """Metadata for a registered benchmark adapter (canonical id)."""

    id: str
    label: str
    description: str = ""
    inputs_description: str = ""
    outputs_description: str = ""
    param_fields: tuple[ParamFieldSpec, ...] = ()


def list_benchmark_types() -> list[BenchmarkTypeInfo]:
    """Canonical benchmark types exposed to the API and UI."""
    return [
        BenchmarkTypeInfo(
            id="humaneval",
            label="HumanEval",
            description="Python function generation from docstrings (HumanEval).",
            inputs_description=HUMANEVAL_INPUTS,
            outputs_description=HUMANEVAL_OUTPUTS,
            param_fields=humaneval_param_fields(),
        ),
        BenchmarkTypeInfo(
            id="swebench",
            label="SWE-bench",
            description="Real-world software engineering repair tasks (SWE-bench).",
            inputs_description=SWEBENCH_INPUTS,
            outputs_description=SWEBENCH_OUTPUTS,
            param_fields=swebench_param_fields(),
        ),
        BenchmarkTypeInfo(
            id="livebench",
            label="LiveBench",
            description="General LLM benchmark across reasoning, math, coding, and more.",
            inputs_description=LIVEBENCH_INPUTS,
            outputs_description=LIVEBENCH_OUTPUTS,
            param_fields=livebench_param_fields(),
        ),
    ]


def canonical_benchmark_type(benchmark_type: str) -> str:
    """Normalize user input to the canonical id stored in the database."""
    normalized = benchmark_type.strip().lower()
    if normalized in {"human-eval", "humaneval"}:
        return "humaneval"
    if normalized in {"swe-bench", "swebench"}:
        return "swebench"
    if normalized in {"livebench", "live-bench"}:
        return "livebench"
    raise ValueError(f"Unsupported benchmark type: {benchmark_type!r}")


def get_adapter(benchmark_type: str, repo_root: Path) -> LLMBenchmarkAdapter:
    canonical = canonical_benchmark_type(benchmark_type)
    if canonical == "humaneval":
        return HumanEvalAdapter(repo_root=repo_root)
    if canonical == "swebench":
        return SWEBenchAdapter(repo_root=repo_root)
    if canonical == "livebench":
        return LiveBenchAdapter(repo_root=repo_root)
    raise ValueError(f"Unsupported benchmark type: {benchmark_type!r}")
