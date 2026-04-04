# LMBench

**LMBench** is an open-source platform for configuring, running, and comparing LLM benchmark workflows through a web UI.

## Features

### Benchmarks & pipelines

- **Multiple benchmark adapters**: **HumanEval**, **SWE-bench**, and **LiveBench**.
- **Pipelines**: name your run, pick a benchmark type, model, parameters, and optionally an **OpenAI-compatible LLM endpoint**. A pipeline becomes **read-only after its first run** so comparisons stay consistent over time.

## Install as a Python CLI (from GitHub, with uv)

[uv](https://docs.astral.sh/uv/) is the supported way to install and run this project as a Python package. You need **Python 3.11–3.13** and **Git** (for installs from GitHub).

### Global CLI with `uv tool install`

Installs the `lmbench` entry point into uv’s tool environment and adds it to your `PATH` (typically alongside other `uv tool` binaries):

```bash
uv tool install git+https://github.com/magiskboy/llm-bench.git
```

To upgrade, run the same `uv tool install` command again with `--force`.

Run the CLI:

```bash
lmbench --help
lmbench run --help
```

**`--mode single`:** starts the HTTP app in the main process and a **separate `multiprocessing.Process`** that consumes run ids from a shared `multiprocessing.Queue` and calls `run_pipeline_job` (no Redis/RQ for the job queue). Set `LMBENCH_DATABASE_URL` as usual. Uvicorn **reload is disabled** in this mode.

## Run LMBench (users — pre-built image)

Use [`docker-compose.prod.yaml`](docker-compose.prod.yaml) to run the published **Docker image** (`nguyenkhacthanh/lmbench:latest`) with **app**, **worker**, and **Redis**. Data is persisted under `./volumes/app/data` on the host.

**Requirements:** Docker and Docker Compose v2.

From the repository root:

```bash
docker compose -f docker-compose.prod.yaml pull
docker compose -f docker-compose.prod.yaml up -d
```

Then open [http://localhost:8000](http://localhost:8000)

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to align on scope and direction.

## License

There may be no root `LICENSE` file yet. Materials under `benchmarks/` may be governed by their own licenses (see those directories).
