import os
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from vtbench.api import router as api_router
from vtbench.lifespan import lifespan

app = FastAPI(
    title="VTNET LLM Benchmark",
    lifespan=lifespan,
)

app.include_router(api_router, prefix="/api")

@app.get("/health")
def health():
    return "ok"

app.mount(
    "/",
    StaticFiles(directory=os.path.join(os.path.dirname(__file__), "web", "dist"), html=True),
    name="web",
)
