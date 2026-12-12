#!/bin/sh
set -eu
exec node "$(dirname "$0")/../apps/desarrollo-seguro/worker/scripts/public-audit-lab/chromium-smoke-v2/cli.mjs" "$@"
