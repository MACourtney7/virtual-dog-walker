#!/bin/sh
# Milestone verification gate.
#
# Runs the repository's existing verification commands in order:
#   1. Rust tests
#   2. Wasm build
#   3. JS contract/unit tests
#   4. Playwright E2E tests
#
# RUN_E2E controls the E2E stage:
#   unset / empty -> treated as 1
#   1             -> run all four stages
#   0             -> run first three stages, mark E2E SKIPPED
#   anything else -> error and exit non-zero before running any stage
set -u

cd "$(dirname "$0")/.." || exit 1
ROOT_DIR="$(pwd)"

# --- Stage registry ---------------------------------------------------------
# Every stage is known before execution. Statuses start as NOT RUN.
STATUS_RUST="NOT RUN"
STATUS_WASM="NOT RUN"
STATUS_JS="NOT RUN"
STATUS_E2E="NOT RUN"

print_summary() {
  echo ""
  echo "=== Verification Summary ==="
  echo "Rust tests:       ${STATUS_RUST}"
  echo "Wasm build:       ${STATUS_WASM}"
  echo "JS contract/unit: ${STATUS_JS}"
  echo "Playwright E2E:   ${STATUS_E2E}"
  echo "============================"
}

# --- RUN_E2E handling -------------------------------------------------------
RUN_E2E="${RUN_E2E:-1}"
case "${RUN_E2E}" in
  1|0) ;;
  *)
    echo "Error: invalid RUN_E2E value '${RUN_E2E}'. Expected '0' or '1'." >&2
    print_summary
    exit 2
    ;;
esac

# --- Stage execution --------------------------------------------------------
# run_stage <status_var_name> <label> <command...>
# On failure, marks the stage FAIL, prints the summary, and exits non-zero.
run_stage() {
  status_var="$1"
  label="$2"
  shift 2

  echo ""
  echo "=== ${label} ==="
  if "$@"; then
    eval "${status_var}=PASS"
    return 0
  fi
  eval "${status_var}=FAIL"
  echo "❌ Stage failed: ${label}" >&2
  print_summary
  exit 1
}

# 1. Rust tests
ZERO_PROTOCOL_MANIFEST="${ROOT_DIR}/../zero_protocol/Cargo.toml"
if [ -f "${ZERO_PROTOCOL_MANIFEST}" ]; then
  run_stage STATUS_RUST "Rust tests" \
    cargo test --manifest-path "${ZERO_PROTOCOL_MANIFEST}"
else
  echo ""
  echo "=== Rust tests ==="
  echo "⏭️  Skipping Rust tests (${ZERO_PROTOCOL_MANIFEST} not found)"
  STATUS_RUST="SKIPPED"
fi

# 2. Wasm build
run_stage STATUS_WASM "Wasm build" \
  bash "${ROOT_DIR}/scripts/build_wasm.sh"

# 3. JS contract/unit tests
run_stage STATUS_JS "JS contract/unit" \
  python3 "${ROOT_DIR}/test/run_tests.py"

# 4. Playwright E2E
if [ "${RUN_E2E}" = "0" ]; then
  STATUS_E2E="SKIPPED"
else
  run_stage STATUS_E2E "Playwright E2E" \
    python3 "${ROOT_DIR}/test/e2e/run_e2e.py" --workers 1
fi

print_summary
exit 0
