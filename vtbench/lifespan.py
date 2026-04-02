from contextlib import asynccontextmanager
from vtbench.utils import init_db, close_db
from fastapi import FastAPI

@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield
    await close_db()