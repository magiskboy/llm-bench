from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _home_dir() -> Path:
    try:
        return Path.home()
    except RuntimeError:
        return Path("/tmp")


def _default_data_root(home_override: str | None) -> Path:
    """``LMBENCH_HOME`` / field ``home``, else macOS Application Support or ``~/.local/share/lmbench`` (XDG-style)."""
    if home_override and home_override.strip():
        return Path(home_override.strip()).expanduser().resolve()
    raw = os.environ.get("LMBENCH_HOME", "").strip()
    if raw:
        return Path(raw).expanduser().resolve()

    h = _home_dir()
    if sys.platform == "darwin":
        return (h / "Library" / "Application Support" / "lmbench").resolve()
    if os.name == "nt":
        la = os.environ.get("LOCALAPPDATA")
        if la:
            return (Path(la) / "lmbench").resolve()
        return (h / "AppData" / "Local" / "lmbench").resolve()
    xdg = os.environ.get("XDG_DATA_HOME", "").strip()
    base = Path(xdg).expanduser() if xdg else h / ".local" / "share"
    return (base / "lmbench").resolve()


def _sqlite_url(db_file: Path) -> str:
    return "sqlite:///" + db_file.resolve().as_posix()


def ensure_lmbench_directories(*, database_url: str, runs_dir: str, upload_dir: str) -> None:
    Path(upload_dir).mkdir(parents=True, exist_ok=True)
    Path(runs_dir).mkdir(parents=True, exist_ok=True)
    if ":memory:" in database_url or "sqlite" not in database_url.split("://", 1)[0].lower():
        return
    normalized = database_url.replace("sqlite+aiosqlite://", "sqlite://").replace(
        "postgresql+asyncpg://", "postgresql://"
    )
    if not normalized.lower().startswith("sqlite"):
        return
    try:
        from sqlalchemy.engine.url import make_url

        u = make_url(normalized)
    except Exception:
        return
    db_part = u.database
    if not db_part:
        return
    db_path = Path(db_part)
    if not db_path.is_absolute():
        db_path = Path.cwd() / db_path
    try:
        db_path = db_path.resolve()
    except OSError:
        db_path = db_path.absolute()
    if db_path.parent != Path("."):
        db_path.parent.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="LMBENCH_", extra="ignore")

    home: str | None = None
    database_url: str = ""
    runs_dir: str = ""
    upload_dir: str = ""
    redis_url: str = "redis://localhost:6379/0"
    queue_backend: Literal["redis", "multiprocessing"] = "redis"

    @model_validator(mode="after")
    def _apply_default_paths(self) -> Self:
        ho = self.home.strip() if self.home and self.home.strip() else None
        root = _default_data_root(ho)
        if not self.database_url.strip():
            self.database_url = _sqlite_url(root / "db.sqlite3")
        if not self.runs_dir.strip():
            self.runs_dir = str(root / "runs")
        if not self.upload_dir.strip():
            self.upload_dir = str(root / "uploads")
        return self


settings = Settings()
