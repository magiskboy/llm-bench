import logging
import os
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from lmbench.api import router as api_router
from lmbench.lifespan import lifespan


app = FastAPI(
    title="LMBench",
    lifespan=lifespan,
)

app.include_router(api_router, prefix="/api")


@app.get("/health")
def health():
    return "ok"


class SPAStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        index_html = FileResponse(os.path.join(self.directory, "index.html"), status_code=200)
        try:
            response = await super().get_response(path, scope)
            if response.status_code == 404:
                return index_html
            return response
        except StarletteHTTPException as e:
            return index_html

static_dir = os.path.join(os.path.dirname(__file__), "web", "dist")
app.mount("/", SPAStaticFiles(directory=static_dir, html=True), name="web")
