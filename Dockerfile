FROM python:3.12-slim-trixie

ARG LMBENCH_VERSION=0.0.1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends docker-cli docker.io ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
    
RUN pip install https://github.com/magiskboy/lmbench/releases/download/v${LMBENCH_VERSION}/lmbench-${LMBENCH_VERSION}-py3-none-any.whl

ENV LMBENCH_RUN_MODE=single
ENV LMBENCH_HOST=0.0.0.0
ENV LMBENCH_PORT=8000
ENV LMBENCH_DATABASE_URL=sqlite:////data/db.sqlite3
ENV LMBENCH_UPLOAD_DIR=/data/lmbench/uploads
ENV LMBENCH_RUNS_DIR=/data/lmbench/runs

ENTRYPOINT ["lmbench", "run"]