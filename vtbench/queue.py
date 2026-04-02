from __future__ import annotations

from redis import Redis
from rq import Queue

from vtbench.settings import settings


def get_redis() -> Redis:
    return Redis.from_url(settings.redis_url)


def get_queue(name: str = "vtbench") -> Queue:
    conn = get_redis()
    return Queue(name, connection=conn)
