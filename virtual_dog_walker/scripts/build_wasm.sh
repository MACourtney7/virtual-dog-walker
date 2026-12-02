#!/usr/bin/env bash
# Shim: the canonical build script lives at the repo root (`scripts/build_wasm.sh`).
# This wrapper lets the pre-commit command `./virtual_dog_walker/scripts/build_wasm.sh`
# resolve when run from the repository root.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

exec "${REPO_ROOT}/scripts/build_wasm.sh" "$@"
