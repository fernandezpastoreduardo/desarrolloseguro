#!/usr/bin/env bash
set -euo pipefail

node scripts/test-development-security-production-smoke-policy.mjs
node scripts/test-development-security-deploy-workflow-policy.mjs
# Retención del deploy (tramo real con dobles en mktemp: rc=0, rc=3, otros) y sintaxis de todos los scripts.
node --test scripts/development-security-retention.spec.mjs
node --test scripts/development-security-egress-scripts.spec.mjs
node --test scripts/development-security-evidence-key.spec.mjs
for script in scripts/*.sh; do bash -n "$script"; done
node --test scripts/smoke-public-domain-scan.spec.mjs
node scripts/test-development-security-compose-policy.mjs
node scripts/test-development-security-dockerignore-policy.mjs
node scripts/test-development-security-egress-policy.mjs
node scripts/test-development-security-egress-probe-policy.mjs
node scripts/test-development-security-tls.mjs
node scripts/test-sonarqube-local-policy.mjs
node --test scripts/run-sonarqube-local.spec.mjs
node --test scripts/lighthouse-lab.spec.mjs
node --test scripts/playwright-image-version-policy.spec.mjs
node --test scripts/lighthouse-static-server.spec.mjs
node --test scripts/pre-commit-scope.spec.mjs
node --test scripts/heavy-gate.spec.mjs
node --test scripts/hook-pnpm-environment.spec.mjs
node --test scripts/check-report-ui-tasks-split.spec.mjs
node scripts/test-pre-push-hook.mjs
node --test scripts/gate-stamp.spec.mjs
node --test scripts/pre-push-gate.spec.mjs
node --test scripts/gate-stamp-partial.spec.mjs
node --test scripts/gate-stamp-git-repos.spec.mjs
node --test scripts/test-retry-policy.spec.mjs
node --test scripts/vitest-run-with-retry.spec.mjs
node --test scripts/check-hooks-path.spec.mjs
node --test scripts/ds-merge-scripts.spec.mjs
node scripts/check-hooks-path.mjs
