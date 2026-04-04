#!/usr/bin/env bash
# Build the Vite SPA into lmbench/web/dist, then produce a Python wheel under build/.
# Requires: uv, Node 22.x + Yarn (use nvm if you manage Node that way).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

WEB_DIR="${ROOT}/lmbench/web"
if [[ ! -f "${WEB_DIR}/package.json" ]]; then
  echo "error: expected ${WEB_DIR}/package.json" >&2
  exit 1
fi

echo "==> Install & build frontend (lmbench/web)"
(
  cd "${WEB_DIR}"
  yarn install --frozen-lockfile
  yarn build
)

DIST_INDEX="${WEB_DIR}/dist/index.html"
if [[ ! -f "${DIST_INDEX}" ]]; then
  echo "error: frontend build did not produce ${DIST_INDEX}" >&2
  exit 1
fi

OUT_DIR="${ROOT}/build"
echo "==> Build wheel -> ${OUT_DIR}"
uv build --wheel --out-dir "${OUT_DIR}" --clear

echo "==> Done:"
ls -la "${OUT_DIR}"/*.whl 2>/dev/null || {
  echo "error: no .whl found in ${OUT_DIR}" >&2
  exit 1
}
