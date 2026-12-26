#!/usr/bin/env bash
# Clave de prueba, efímera, para cifrar las evidencias visuales: 32 bytes aleatorios en base64 que no se imprimen.
# Sin este secreto no arranca la pila de un árbol cuyo compose lo declara.
set -euo pipefail
file="${1:?falta el directorio de secretos}/development_security_evidence_capture_key"
(umask 077; openssl rand -base64 32 >"$file")
chmod 0600 "$file"
