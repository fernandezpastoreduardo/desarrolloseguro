#!/usr/bin/env bash
set -euo pipefail

MODE=${1:-}
USAGE="Usage: pnpm ci:verify <quality|static|tests-platform|tests-worker|build|sandbox|postgres|audit>"
case "$MODE" in
  quality | static | tests-platform | tests-worker | build | sandbox | postgres | audit) ;;
  *)
    echo "$USAGE" >&2
    exit 2
    ;;
esac

# Each run_* function is one CI quality job (see .github/workflows/ci.yml).
# `quality` composes them all for a complete local run.
run_static() {
  pnpm migrations:check
  pnpm audit:preflight
  node scripts/check-internal-audit-config.spec.mjs
  node scripts/test-internal-audit-identity-policy.mjs
  node --test scripts/check-internal-audit-resources.spec.mjs
  node scripts/test-internal-audit-route-policy.mjs
  node --test scripts/check-certification-transition.spec.mjs
  node --test scripts/require-postgres-test-env.spec.mjs
  node --test scripts/operational-config-variables.spec.mjs
  node --test scripts/caddyfile-hsts.spec.mjs
  node scripts/test-development-security-egress-policy.mjs
  bash scripts/ci-preflight.sh
  pnpm lint
  pnpm typecheck
}

run_tests_platform() {
  pnpm --filter @desarrolloseguro/core test
  pnpm --filter @desarrolloseguro/persistence test
  pnpm --filter @desarrolloseguro/web test
  pnpm --filter @desarrolloseguro/api test
}

run_tests_worker() {
  pnpm --filter @desarrolloseguro/worker test
}

run_build() {
  pnpm build
}

run_sandbox() {
  pnpm sandbox:check
}

case "$MODE" in
  quality)
    run_static
    run_tests_platform
    run_tests_worker
    run_build
    run_sandbox
    ;;
  static) run_static ;;
  tests-platform) run_tests_platform ;;
  tests-worker) run_tests_worker ;;
  build) run_build ;;
  sandbox) run_sandbox ;;
  postgres)
    node --test scripts/require-postgres-test-env.spec.mjs scripts/run-postgres-integration.spec.mjs
    node scripts/require-postgres-test-env.mjs
    pnpm test:postgres
    ;;
  audit)
    node scripts/test-development-security-dependency-audit-policy.mjs
    # Production high/critical advisories block delivery. Development-only high advisories
    # remain visible in the log and block at critical while an upstream fix is unpatched.
    pnpm audit --audit-level critical
    pnpm audit --prod --audit-level high
    ;;
esac
