from __future__ import annotations

from pathlib import Path

from vtbench.adapters.base import LLMBenchmarkAdapter
from vtbench.adapters.humaneval_adapter import HumanEvalAdapter
from vtbench.adapters.swebench_adapter import SWEBenchAdapter


def get_adapter(benchmark_type: str, repo_root: Path) -> LLMBenchmarkAdapter:
    normalized = benchmark_type.strip().lower()
    if normalized in {"human-eval", "humaneval"}:
        return HumanEvalAdapter(repo_root=repo_root)
    if normalized in {"swe-bench", "swebench"}:
        return SWEBenchAdapter(repo_root=repo_root)
    raise ValueError(f"Unsupported benchmark type: {benchmark_type}")
