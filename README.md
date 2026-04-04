# LMBench

**LMBench** is an open-source platform for configuring, running, and comparing LLM benchmark workflows through a web UI.

## Features

### Benchmarks & pipelines

- **Multiple benchmark adapters**: **HumanEval**, **SWE-bench**, and **LiveBench**.
- **Pipelines**: name your run, pick a benchmark type, model, parameters, and optionally an **OpenAI-compatible LLM endpoint**. A pipeline becomes **read-only after its first run** so comparisons stay consistent over time.

## Install as a Python CLI (from GitHub, with uv)

[uv](https://docs.astral.sh/uv/) is the supported way to install and run this project as a Python package. You need **Python 3.11–3.13** and **Git** (for installs from GitHub).

### Global CLI

Installs the `lmbench` via `pip`

```bash
$ pip install https://github.com/magiskboy/lmbench/releases/download/v0.0.1/lmbench-0.0.1-py3-none-any.whl
```

Run the CLI:

```bash
lmbench --help
lmbench run --help
```

## Run LMBench (users — pre-built image)

```bash
docker pull ghcr.io/magiskboy/lmbench:0.0.1
docker run -dit --name lmbench -p 8000:8000 lmbench:0.0.1
```

Then open [http://localhost:8000](http://localhost:8000)

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to align on scope and direction.

## License

There may be no root `LICENSE` file yet. Materials under `benchmarks/` may be governed by their own licenses (see those directories).
