from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from typing import Any, Literal
from uuid import uuid4

from lmbench.settings import settings

logger = logging.getLogger(__name__)

_override: QueueAdapter | None = None
_lazy_adapter: QueueAdapter | None = None


class QueueAdapter(ABC):
    """Abstract enqueue API for pipeline runs (Redis/RQ vs multiprocessing queue)."""

    @abstractmethod
    def enqueue_run(self, run_id: str) -> str:
        """Schedule running the pipeline for ``run_id``; return an opaque job id."""


class RqRedisQueueAdapter(QueueAdapter):
    def enqueue_run(self, run_id: str) -> str:
        from lmbench.queue import get_queue

        q = get_queue("lmbench")
        job = q.enqueue(
            "lmbench.worker.run_pipeline_job",
            run_id=run_id,
            job_timeout=60 * 60,
            result_ttl=60 * 60,
            failure_ttl=24 * 60 * 60,
        )
        return str(job.id)


class MultiprocessingQueueAdapter(QueueAdapter):
    """Puts ``run_id`` on a shared ``multiprocessing.Queue`` consumed by a worker process."""

    def __init__(self, job_queue: Any) -> None:
        self._q = job_queue

    def enqueue_run(self, run_id: str) -> str:
        self._q.put(run_id)
        return f"mp-{uuid4()}"


def mp_worker_main(job_queue: Any) -> None:
    """Spawn-compatible entrypoint: read run ids from ``job_queue`` until ``None``."""
    from lmbench.worker import run_pipeline_job

    while True:
        run_id = job_queue.get()
        if run_id is None:
            break
        if not isinstance(run_id, str):
            logger.warning("mp worker skipping non-str payload: %r", run_id)
            continue
        try:
            run_pipeline_job(run_id)
        except Exception:
            logger.exception("mp worker failed run_id=%s", run_id)


def set_queue_adapter_override(adapter: QueueAdapter | None) -> None:
    """Used by ``--mode single`` so the API uses the shared process queue before startup."""
    global _override
    _override = adapter


def get_queue_adapter() -> QueueAdapter:
    global _lazy_adapter
    if _override is not None:
        return _override
    if _lazy_adapter is None:
        backend: Literal["redis", "multiprocessing"] = settings.queue_backend
        if backend == "multiprocessing":
            raise RuntimeError(
                "LMBENCH_QUEUE_BACKEND=multiprocessing is only valid when started with "
                "`lmbench run --mode single` (shared queue is created by the CLI)."
            )
        _lazy_adapter = RqRedisQueueAdapter()
    return _lazy_adapter


def reset_queue_adapter_for_tests() -> None:
    global _override, _lazy_adapter
    _override = None
    _lazy_adapter = None
