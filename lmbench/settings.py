from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    runs_dir: str = "/tmp/lmbench/runs"
    # Shared with workers; pipeline uploads must land here (or a mounted volume).
    upload_dir: str = "/tmp/lmbench/uploads"

    class Config:
        env_prefix = "LMBENCH_"

settings = Settings()