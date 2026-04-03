# LMBench

**LMBench** is an open-source platform for configuring, running, and comparing LLM benchmark workflows through a web UI.

## Features

### Benchmarks & pipelines

- **Multiple benchmark adapters**: **HumanEval**, **SWE-bench**, and **LiveBench**.
- **Pipelines**: name your run, pick a benchmark type, model, parameters, and optionally an **OpenAI-compatible LLM endpoint**. A pipeline becomes **read-only after its first run** so comparisons stay consistent over time.

## Run LMBench (users — pre-built image)

Use [`docker-compose.local.yaml`](docker-compose.local.yaml) to run the published **Docker image** (`nguyenkhacthanh/lmbench:latest`) with **app**, **worker**, and **Redis**. Data is persisted under `./volumes/app/data` on the host.

**Requirements:** Docker and Docker Compose v2.

From the repository root:

```bash
docker compose -f docker-compose.local.yaml pull
docker compose -f docker-compose.local.yaml up -d
```

Then open [http://localhost:8000](http://localhost:8000)

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to align on scope and direction.

## License

There may be no root `LICENSE` file yet. Materials under `benchmarks/` may be governed by their own licenses (see those directories).
