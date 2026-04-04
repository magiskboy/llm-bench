from __future__ import annotations

from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlmodel.ext.asyncio.session import AsyncSession

from lmbench.database import async_database_url, init_schema, register_sqlite_pragma
from lmbench.settings import ensure_lmbench_directories, settings

_engine: AsyncEngine | None = None
_async_session_maker: async_sessionmaker[AsyncSession] | None = None


async def init_db() -> None:
    global _engine, _async_session_maker
    if _engine is not None:
        return
    ensure_lmbench_directories(
        database_url=settings.database_url,
        runs_dir=settings.runs_dir,
        upload_dir=settings.upload_dir,
    )
    url = async_database_url(settings.database_url)
    connect_args = {"check_same_thread": False} if "sqlite" in url.partition("://")[0].lower() else {}
    _engine = create_async_engine(url, echo=False, connect_args=connect_args)
    if "sqlite" in url.partition("://")[0].lower():
        register_sqlite_pragma(_engine)
    _async_session_maker = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)
    await init_schema(_engine)


async def close_db() -> None:
    global _engine, _async_session_maker
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _async_session_maker = None


def get_engine() -> AsyncEngine:
    if _engine is None:
        raise RuntimeError("Database engine is not initialized")
    return _engine


def get_session_maker() -> async_sessionmaker[AsyncSession]:
    if _async_session_maker is None:
        raise RuntimeError("Database session factory is not initialized")
    return _async_session_maker


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    maker = get_session_maker()
    async with maker() as session:
        yield session
