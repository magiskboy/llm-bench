from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import itertools
import json
from typing import Callable, List, Literal, Union

import numpy as np
import tqdm

from lmbench.benchmarks.human_eval.data import HUMAN_EVAL, read_problems, stream_jsonl
from lmbench.benchmarks.human_eval.execution import check_correctness

EvalPhaseProgress = Callable[[Literal["submit", "run", "write"], int, int], None]


def _count_jsonl_rows(path: str) -> int:
    """Match :func:`stream_jsonl` non-empty line semantics."""
    n = 0
    with open(path, encoding="utf-8") as fp:
        for line in fp:
            if any(not x.isspace() for x in line):
                n += 1
    return n


def estimate_pass_at_k(
    num_samples: Union[int, List[int], np.ndarray],
    num_correct: Union[List[int], np.ndarray],
    k: int,
) -> np.ndarray:
    """
    Estimates pass@k of each problem and returns them in an array.
    """

    def estimator(n: int, c: int, k: int) -> float:
        if n - c < k:
            return 1.0
        return 1.0 - np.prod(1.0 - k / np.arange(n - c + 1, n + 1))

    if isinstance(num_samples, int):
        num_samples_it = itertools.repeat(num_samples, len(num_correct))
    else:
        assert len(num_samples) == len(num_correct)
        num_samples_it = iter(num_samples)

    return np.array([estimator(int(n), int(c), k) for n, c in zip(num_samples_it, num_correct)])


def evaluate_functional_correctness(
    sample_file: str,
    k: List[int] = [1, 10, 100],
    n_workers: int = 4,
    timeout: float = 3.0,
    problem_file: str = HUMAN_EVAL,
    on_phase_progress: EvalPhaseProgress | None = None,
):
    """
    Evaluates functional correctness of generated samples.
    Writes per-sample details to f"{sample_file}_results.jsonl".

    ``on_phase_progress(phase, current, total)`` — ``phase`` is ``submit`` (queue checks),
    ``run`` (finished checks), or ``write`` (results jsonl rows).
    """
    problems = read_problems(problem_file)
    n_expected = _count_jsonl_rows(sample_file)

    with ThreadPoolExecutor(max_workers=n_workers) as executor:
        futures = []
        completion_id = Counter()
        n_samples = 0
        results = defaultdict(list)

        print("Reading samples...")
        for sample in tqdm.tqdm(stream_jsonl(sample_file)):
            task_id = sample["task_id"]
            completion = sample["completion"]
            args = (problems[task_id], completion, timeout, completion_id[task_id])
            future = executor.submit(check_correctness, *args)
            futures.append(future)
            completion_id[task_id] += 1
            n_samples += 1
            if on_phase_progress is not None:
                on_phase_progress("submit", n_samples, n_expected)

        assert len(completion_id) == len(problems), "Some problems are not attempted."

        print("Running test suites...")
        done_run = 0
        for future in tqdm.tqdm(as_completed(futures), total=len(futures)):
            result = future.result()
            results[result["task_id"]].append((result["completion_id"], result))
            done_run += 1
            if on_phase_progress is not None:
                on_phase_progress("run", done_run, len(futures))

    total, correct = [], []
    for result in results.values():
        result.sort()
        passed = [r[1]["passed"] for r in result]
        total.append(len(passed))
        correct.append(sum(passed))
    total = np.array(total)
    correct = np.array(correct)

    pass_at_k = {
        f"pass@{kk}": estimate_pass_at_k(total, correct, kk).mean()
        for kk in k
        if (total >= kk).all()
    }

    def combine_results():
        for sample in stream_jsonl(sample_file):
            task_id = sample["task_id"]
            result = results[task_id].pop(0)
            sample["result"] = result[1]["result"]
            sample["passed"] = result[1]["passed"]
            yield sample

    out_file = sample_file + "_results.jsonl"
    print(f"Writing results to {out_file}...")
    written = 0
    with open(out_file, "w", encoding="utf-8") as fout:
        for sample in tqdm.tqdm(combine_results(), total=n_samples):
            fout.write(json.dumps(sample, ensure_ascii=False) + "\n")
            written += 1
            if on_phase_progress is not None:
                on_phase_progress("write", written, n_samples)
    return pass_at_k
