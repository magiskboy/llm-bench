from typing import Literal

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    runs_dir: str = "/tmp/lmbench/runs"
    upload_dir: str = "/tmp/lmbench/uploads"
    queue_backend: Literal["redis", "multiprocessing"] = "redis"

    class Config:
        env_prefix = "LMBENCH_"

settings = Settings()