from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import click


def _env_truthy(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


def _set_env_if_given(name: str, value: Any) -> None:
    if value is None:
        return
    os.environ[name] = str(value)


def _apply_lmbench_env(
    *,
    database_url: str | None,
    redis_url: str | None,
    runs_dir: str | None,
    upload_dir: str | None,
) -> None:
    _set_env_if_given("LMBENCH_DATABASE_URL", database_url)
    _set_env_if_given("LMBENCH_REDIS_URL", redis_url)
    _set_env_if_given("LMBENCH_RUNS_DIR", runs_dir)
    _set_env_if_given("LMBENCH_UPLOAD_DIR", upload_dir)


@click.group()
def cli() -> None:
    """LMBench command-line interface."""


@cli.command("run")
@click.option(
    "--mode",
    type=click.Choice(["main", "worker", "single"]),
    required=True,
    envvar="LMBENCH_RUN_MODE",
    help=(
        "main: API + static UI (RQ jobs need a separate worker + Redis). "
        "worker: RQ worker process. "
        "single: API + one mp.Process worker via a multiprocessing queue (no Redis for jobs)."
    ),
)
@click.option(
    "--host",
    default="127.0.0.1",
    show_default=True,
    envvar="LMBENCH_HOST",
    help="Bind address (main / single modes).",
)
@click.option(
    "--port",
    default=8000,
    show_default=True,
    type=int,
    envvar="LMBENCH_PORT",
    help="Listen port (main / single modes).",
)
@click.option(
    "--reload",
    "reload_flag",
    is_flag=True,
    default=False,
    help="Enable uvicorn autoreload (main mode; dev only).",
)
@click.option(
    "--database-url",
    "database_url",
    default=None,
    envvar="LMBENCH_DATABASE_URL",
    help="Overrides LMBENCH_DATABASE_URL when set.",
)
@click.option(
    "--redis-url",
    "redis_url",
    default=None,
    envvar="LMBENCH_REDIS_URL",
    help="Overrides LMBENCH_REDIS_URL when set.",
)
@click.option(
    "--runs-dir",
    "runs_dir",
    default=None,
    envvar="LMBENCH_RUNS_DIR",
    help="Overrides LMBENCH_RUNS_DIR when set.",
)
@click.option(
    "--upload-dir",
    "upload_dir",
    default=None,
    envvar="LMBENCH_UPLOAD_DIR",
    help="Overrides LMBENCH_UPLOAD_DIR when set.",
)
def run_cmd(
    mode: str,
    host: str,
    port: int,
    reload_flag: bool,
    database_url: str | None,
    redis_url: str | None,
    runs_dir: str | None,
    upload_dir: str | None,
) -> None:
    """Run the API or the background worker."""
    if mode == "single":
        os.environ.setdefault("LMBENCH_QUEUE_BACKEND", "multiprocessing")

    _apply_lmbench_env(
        database_url=database_url,
        redis_url=redis_url,
        runs_dir=runs_dir,
        upload_dir=upload_dir,
    )

    if mode in ("main", "single"):
        import lmbench
        import uvicorn

        reload_root = str(Path(lmbench.__file__).resolve().parent)
        if mode == "single":
            _run_main_with_mp_worker(host, port)
            return

        reload = reload_flag or _env_truthy("LMBENCH_RELOAD")
        uvicorn.run(
            "lmbench.main:app",
            host=host,
            port=port,
            reload=reload,
            reload_dirs=[reload_root] if reload else None,
        )
        return

    from redis import Redis
    from rq import Worker

    from lmbench.settings import settings

    redis_conn = Redis.from_url(settings.redis_url)
    worker = Worker(["lmbench"], connection=redis_conn)
    worker.work()


def _run_main_with_mp_worker(host: str, port: int) -> None:
    import multiprocessing as mp

    import uvicorn

    from lmbench.queue_adapter import (
        MultiprocessingQueueAdapter,
        mp_worker_main,
        set_queue_adapter_override,
    )

    ctx = mp.get_context("spawn")
    job_q: mp.Queue = ctx.Queue()
    proc = ctx.Process(target=mp_worker_main, args=(job_q,), name="lmbench-worker")
    proc.start()
    set_queue_adapter_override(MultiprocessingQueueAdapter(job_q))

    shutdown_done = False

    def shutdown() -> None:
        nonlocal shutdown_done
        if shutdown_done:
            return
        shutdown_done = True
        set_queue_adapter_override(None)
        try:
            job_q.put_nowait(None)
        except Exception:
            try:
                job_q.put(None, timeout=5)
            except Exception:
                pass
        proc.join(timeout=30)
        if proc.is_alive():
            proc.terminate()
            proc.join(timeout=10)
        if proc.is_alive():
            proc.kill()
            proc.join(timeout=5)

    import signal

    def on_signal(signum: int, frame: object | None) -> None:
        shutdown()
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)

    try:
        uvicorn.run(
            "lmbench.main:app",
            host=host,
            port=port,
            reload=False,
            reload_dirs=None,
        )
    finally:
        shutdown()


def main() -> None:
    cli()


if __name__ == "__main__":
    main()
