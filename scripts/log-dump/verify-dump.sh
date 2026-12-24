#!/usr/bin/env bash
# Puerta de volcado para recrear contenedores (fail-closed; persistent-logs-dump.md §20): verify → dump.
# Si alguna etapa falla, sale 3 y recrear-cycle.sh no recrea ni archiva nada.
HERE=$(cd "$(dirname "$0")" && pwd)
if ! bash "$HERE/verify.sh"; then
  echo "gate=verify_failed" >&2
  exit 3
fi
if ! bash "$HERE/dump.sh"; then
  echo "gate=dump_failed" >&2
  exit 3
fi
echo "gate=ok"
