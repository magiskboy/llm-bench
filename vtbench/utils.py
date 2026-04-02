import asyncpg as apg
from vtbench.settings import settings

_pg_pool: apg.Pool | None = None

async def init_db():
    global _pg_pool
    _pg_pool = await apg.create_pool(
        settings.database_url,
        min_size=1,
        max_size=10,
    )

async def close_db():
    global _pg_pool
    await _pg_pool.close()
    _pg_pool = None