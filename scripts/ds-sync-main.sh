#!/usr/bin/env bash
# Sincroniza main con origin/main (solo fast-forward). Se ejecuta desde el checkout que tiene main.
# Salida: SYNC_OK <ahead> <behind> | SYNC_SKIP_DIRTY | SYNC_FAIL_NOT_FAST_FORWARD (sale con 1) | nada si la rama actual no es main.
set -euo pipefail
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
root="$(git rev-parse --show-toplevel)"
cd "$root"
[ "$(git branch --show-current)" = main ] || exit 0
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo SYNC_SKIP_DIRTY; exit 0; }
git fetch -q origin
if git merge --ff-only origin/main >/dev/null 2>&1; then
  echo "SYNC_OK $(git rev-list --left-right --count main...origin/main | tr '\t' ' ')"
else
  echo SYNC_FAIL_NOT_FAST_FORWARD
  exit 1
fi
