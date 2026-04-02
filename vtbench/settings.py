from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    runs_dir: str = "demo/.runs/vtbench"

    class Config:
        env_prefix = "VTBENCH_"

settings = Settings()