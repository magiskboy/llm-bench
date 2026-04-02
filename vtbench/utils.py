import asyncpg as apg
from vtbench.settings import settings
from vtbench.repo import init_schema

_pg_pool: apg.Pool | None = None

async def init_db():
    global _pg_pool
    _pg_pool = await apg.create_pool(
        settings.database_url,
        min_size=1,
        max_size=10,
    )
    await init_schema(_pg_pool)

async def close_db():
    global _pg_pool
    await _pg_pool.close()
    _pg_pool = None


def get_pool() -> apg.Pool:
    if _pg_pool is None:
        raise RuntimeError("Database pool is not initialized")
    return _pg_pool