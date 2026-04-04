FROM node:22.22-trixie-slim AS web-builder
WORKDIR /app
COPY lmbench/web/package.json lmbench/web/yarn.lock /app/
RUN corepack enable && corepack prepare yarn@1.22.22 --activate
RUN yarn install --frozen-lockfile
COPY lmbench/web/ /app/
RUN yarn build

FROM python:3.12-slim-trixie
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

WORKDIR /app

COPY pyproject.toml uv.lock README.md /app/

ENV UV_NO_DEV=1
ENV PYTHONPATH=/app
ENV PATH="/app/.venv/bin:$PATH"

RUN apt-get update \
    && apt-get install -y --no-install-recommends docker-cli docker.io ca-certificates git \
    && rm -rf /var/lib/apt/lists/*

COPY lmbench/ lmbench/
RUN rm -rf lmbench/web
COPY --from=web-builder /app/dist/ /app/lmbench/web/dist/

RUN uv sync --frozen --no-dev

ENV LMBENCH_RUN_MODE=main
ENV LMBENCH_HOST=0.0.0.0
ENV LMBENCH_PORT=8000

ENTRYPOINT ["uv", "run", "lmbench"]