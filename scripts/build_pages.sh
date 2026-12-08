#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
DIST_DIR="${PROJECT_ROOT}/dist"

echo "=== Building Cloudflare Pages Distribution ==="

# Sync ZeroChatWidget from zero_chat (idempotent; also done by build_wasm.sh).
echo "Syncing ZeroChatWidget from zero_chat..."
ZERO_CHAT_DIR="${PROJECT_ROOT}/../zero_chat"
if [[ -f "${ZERO_CHAT_DIR}/zero_client/widget/zero_chat_widget.js" && -f "${ZERO_CHAT_DIR}/zero_client/widget/zero_chat_widget.css" ]]; then
    mkdir -p "${PROJECT_ROOT}/src/ui"
    cp "${ZERO_CHAT_DIR}/zero_client/widget/zero_chat_widget.js" "${PROJECT_ROOT}/src/ui/zero_chat_widget.js"
    cp "${ZERO_CHAT_DIR}/zero_client/widget/zero_chat_widget.css" "${PROJECT_ROOT}/src/ui/zero_chat_widget.css"
    echo "✅ ZeroChatWidget synced to src/ui/"
fi

if [[ "${SKIP_WASM_BUILD:-0}" != "1" ]]; then
    bash "${SCRIPT_DIR}/build_wasm.sh"
else
    echo "⏭️  SKIP_WASM_BUILD=1: reusing committed src/wasm/ and src/wasm_core/ bundles."
fi

# Verify wasm outputs exist before copying into dist.
for wasm_file in \
    "${PROJECT_ROOT}/src/wasm/zero_mesh.js" \
    "${PROJECT_ROOT}/src/wasm/zero_mesh_bg.wasm"; do
    if [[ ! -f "${wasm_file}" ]]; then
        echo "Error: expected wasm artifact missing: ${wasm_file}" >&2
        exit 1
    fi
done

rm -rf "${DIST_DIR}"
mkdir -p "${DIST_DIR}"

echo "Copying static runtime assets..."
cp "${PROJECT_ROOT}/index.html" "${DIST_DIR}/"
cp "${PROJECT_ROOT}/_headers" "${DIST_DIR}/_headers"
cp -r "${PROJECT_ROOT}/src" "${DIST_DIR}/"

# Prune non-runtime files that might exist inside src/
"${PROJECT_ROOT}/scripts/prune_dist.sh" "${DIST_DIR}"

if [[ -f "${PROJECT_ROOT}/favicon.svg" ]]; then
    cp "${PROJECT_ROOT}/favicon.svg" "${DIST_DIR}/favicon.svg"
fi

# Emit build-time version.json and Cloudflare Pages _headers
if [[ "${GITHUB_REF_TYPE:-}" == "tag" && -n "${GITHUB_REF_NAME:-}" ]]; then
    APP_VERSION="${GITHUB_REF_NAME}"
else
    APP_VERSION="$(git -C "${PROJECT_ROOT}" describe --tags --always 2>/dev/null || true)"
    if [[ -z "${APP_VERSION}" ]]; then
        PKG_VER="$(node -e "console.log(require('${PROJECT_ROOT}/package.json').version)" 2>/dev/null || echo "0.1.0")"
        APP_VERSION="${PKG_VER}-$(date -u +%Y%m%d%H%M%S)"
    fi
fi
printf '{"version":"%s"}\n' "${APP_VERSION}" > "${DIST_DIR}/version.json"

cat > "${DIST_DIR}/_headers" << 'EOF'
/version.json
  Cache-Control: no-store

/
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache
EOF

# Verify dist mirrors source for critical runtime files.
if [[ -f "${PROJECT_ROOT}/src/net/zero_mesh_network.js" ]]; then
    if ! cmp -s "${PROJECT_ROOT}/src/net/zero_mesh_network.js" "${DIST_DIR}/src/net/zero_mesh_network.js"; then
        echo "Error: dist/src/net/zero_mesh_network.js does not match src/net/zero_mesh_network.js" >&2
        exit 1
    fi
fi

echo "✅ Distribution built successfully in ${DIST_DIR}"
