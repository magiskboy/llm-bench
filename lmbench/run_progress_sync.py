"""Synchronous persistence of run progress for the worker (adapter runs block the asyncio loop)."""

from __future__ import annotations

import json
import threading
import time
from typing import Any
from uuid import UUID

from sqlmodel import Session, create_engine

from lmbench.orm_models import PipelineRun
from lmbench.settings import settings

_engine_lock = threading.Lock()
_sync_engine = None


def _get_sync_engine():
    global _sync_engine
    with _engine_lock:
        if _sync_engine is None:
            kw: dict[str, Any] = {}
            if "sqlite" in settings.database_url.lower():
                kw["connect_args"] = {"check_same_thread": False}
            _sync_engine = create_engine(settings.database_url, echo=False, pool_pre_ping=True, **kw)
        return _sync_engine


def sync_persist_run_progress(run_id: UUID, payload: dict[str, Any] | None) -> None:
    """Write ``PipelineRun.progress`` using a sync engine (safe from RQ worker threads)."""
    engine = _get_sync_engine()
    with Session(engine) as session:
        row = session.get(PipelineRun, run_id)
        if not row:
            return
        row.progress = payload
        session.add(row)
        session.commit()


class ThrottledRunProgressWriter:
    """
    Coalesce frequent progress updates; worker threads may call :meth:`push` concurrently
    (e.g. HumanEval eval thread pool).
    """

    def __init__(self, run_id: UUID, *, min_interval_s: float = 0.25) -> None:
        self._run_id = run_id
        self._min_interval_s = min_interval_s
        self._lock = threading.Lock()
        self._latest: dict[str, Any] | None = None
        self._last_flush = 0.0

    def push(self, payload: dict[str, Any]) -> None:
        with self._lock:
            self._latest = payload
            now = time.monotonic()
            if now - self._last_flush >= self._min_interval_s:
                self._flush_nolock(now)

    def flush(self) -> None:
        with self._lock:
            if self._latest is None:
                return
            self._flush_nolock(time.monotonic())

    def _flush_nolock(self, now: float) -> None:
        if self._latest is None:
            return
        payload = self._latest
        sync_persist_run_progress(self._run_id, payload)
        self._last_flush = now
        try:
            from redis import Redis

            r = Redis.from_url(settings.redis_url)
            run_id_str = str(self._run_id)
            r.publish(f"lmbench:runs:{run_id_str}", json.dumps({"type": "progress", **payload}))
        except Exception:
            return
