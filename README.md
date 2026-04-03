# VT Bench

**VT Bench** is a web application for running and exploring LLM benchmarking workflows. It ships as a **FastAPI** backend with a **React + Vite** frontend, optional **PostgreSQL** for persistence, and Docker-based production and development workflows.

---

## Overview

| Layer        | Stack                                      |
|-------------|---------------------------------------------|
| API         | Python 3.12+, FastAPI, Uvicorn, asyncpg     |
| Frontend    | React 19, TypeScript, Vite 8              |
| Packaging   | [uv](https://docs.astral.sh/uv/) (Python), Yarn 1 (web) |
| Containers  | Multi-stage Dockerfile, Docker Compose      |

The API exposes JSON under `/api`, a liveness check at `/health`, and serves the built SPA from `/` in production.

---

## Prerequisites

- **Docker** & **Docker Compose** v2 (with [Compose Watch](https://docs.docker.com/compose/how-tos/development/use-compose-watch/) for local dev sync)
- For **local (non-Docker) development**: Python ≥ 3.11, [uv](https://docs.astral.sh/uv/), Node.js 22+, Yarn, and a running PostgreSQL instance

---

## Quick start (Docker)

From the repository root:

```bash
docker compose up --build
```

- **App:** [http://localhost:8000](http://localhost:8000)
- **Health:** [http://localhost:8000/health](http://localhost:8000/health)
- **PostgreSQL:** `localhost:5432` (user / password / database: `lmbench` — see `docker-compose.yaml`)

The default API process uses the connection string set in Compose (`VTBENCH_DATABASE_URL`).

---

## Configuration

Environment variables use the prefix **`VTBENCH_`**. Settings are loaded via [Pydantic Settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/).

| Variable               | Description                    |
|------------------------|--------------------------------|
| `VTBENCH_DATABASE_URL` | PostgreSQL URL (required)      |

Example:

```bash
export VTBENCH_DATABASE_URL="postgresql://user:pass@localhost:5432/dbname"
```

---

## Development

### Docker Compose Watch (recommended)

Uses `Dockerfile.dev`: **Vite** (HMR on port **5173**) and **Uvicorn** (`--reload` on port **8000**) in one container, with file sync into the container.

```bash
docker compose watch
```

- **Frontend (HMR):** [http://localhost:5173](http://localhost:5173) — proxies `/api` and `/health` to the API
- **API:** [http://localhost:8000](http://localhost:8000)

The merged Compose stack still includes **PostgreSQL**; ensure `VTBENCH_DATABASE_URL` matches your Compose DB (as in `docker-compose.yaml`) when using the default configuration.

### Local toolchain (without Docker)

```bash
# Python dependencies
uv sync

# Frontend dependencies
cd vtbench/web && yarn install && cd ../..

# Terminal 1 — API (set VTBENCH_DATABASE_URL first)
uv run uvicorn vtbench.main:app --reload --reload-dir vtbench

# Terminal 2 — Vite dev server
cd vtbench/web && yarn dev
```

---

## Production image

The default **`Dockerfile`** builds the web assets in a Node stage, installs Python dependencies with `uv sync --frozen`, and runs Uvicorn on port `8000`:

```bash
docker build -t vt-bench:latest .
docker run --rm -e VTBENCH_DATABASE_URL="postgresql://..." -p 8000:8000 vt-bench:latest
```

---

## Project layout

```
vt-bench/
├── vtbench/           # Application package (API, settings, DB helpers, web dist output)
│   └── web/           # React + Vite source (dev) / built assets copied into vtbench/web/dist
├── pyproject.toml     # Python project & dependencies (uv)
├── uv.lock
├── Dockerfile         # Production image
├── Dockerfile.dev     # Dev image (API + Vite in one container)
├── docker-compose.yaml
└── docker-compose.override.yaml   # Local dev: merged automatically by Compose
```

The `benchmarks/` directory contains additional benchmark datasets and tooling (e.g. SWE-bench, HumanEval) with their own READMEs and licenses where applicable.

---

## API sketch

| Method | Path        | Description        |
|--------|-------------|--------------------|
| `GET`  | `/health`   | Liveness (`"ok"`)  |
| `GET`  | `/api/`     | API root (JSON)    |

Extend routes under `vtbench/api.py` and include them from `vtbench/main.py`.

---

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to discuss direction and scope.

1. Fork the repository and create a branch from `main`.
2. Run tests and linters if/when they are added to the project.
3. Submit a PR with a clear description of the change and any breaking implications.

---

## License

This repository does not yet include a root-level license file. Third-party materials under `benchmarks/` may be governed by their own licenses (see those subdirectories).

If you maintain this project publicly, add a `LICENSE` file at the root and reference it here.
