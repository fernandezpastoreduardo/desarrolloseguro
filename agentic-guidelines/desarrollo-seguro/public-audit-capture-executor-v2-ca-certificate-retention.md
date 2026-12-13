# Retención local del certificado CA del LAB V2

## Objetivo y límites

Mantener el certificado público `ca.pem` generado para el TLS sintético en el
directorio efímero del run, porque el executor debe importarlo en NSS antes de
navegar con Chromium. El material privado `ca.key`, CSR, serial y extensiones
temporales se elimina tras generar y validar la cadena. La fixture conserva su
certificado hoja/clave; el executor monta solo `ca.pem` como solo lectura.

Esta es custodia temporal de material criptográfico sintético del LAB, no
captura ni tráfico original. No cambia la retención de informes ni auditoría
privada, producción, Grumphya, scheduler, sellos o certificación.

## Contrato de archivos

1. Directorio run-scoped sigue en modo `0700`, ownership del usuario LAB y ruta
   exacta bajo `/private/tmp/public-audit-v2-<runId>/certificates`.
2. Tras preparar CA y leaf, validar firma de leaf, propósito `sslserver` y SAN
   sintético exacto. Retener exactamente `ca.pem`, `leaf.pem`, `leaf.key`; borrar
   `ca.key`, `ca.srl`, CSR y archivos ext. No permitir extras/symlinks/hardlinks.
3. `ca.pem` y `leaf.pem` quedan `0444`; `leaf.key` queda `0400`. Directorio
   `0700` limita acceso del host pese a que certs son públicos. No retener clave
   privada de CA en ningún path tras completar generación.
4. El planner executor recibe exactamente
   `<certificateDirectory>/ca.pem` como fuente readonly para su path fijo
   `/run/public-audit-lab/fixture-ca.pem`. El contexto scoped y la inspección
   Docker usan el mismo path existente, validado bajo el run.
5. Cleanup elimina solo esos nombres permitidos, tras cleanup de Docker
   confirmado. Si encuentra archivo no previsto, symlink, ownership/mode/link
   drift, falla cerrado y conserva el directorio para reconciliación.

## Aceptación y pruebas

- TDD confirma el plan chmod exacto de CA pública, leaf pública y leaf key
  privada; CA private key/CSR/serial/ext no permanecen después de preparar.
- `assertPreparedDirectory` admite solo los tres archivos y valida type, owner,
  nlink y modos exactos; alteraciones y files extra fallan.
- Contratos de cleanup prueban retirada de `ca.pem` junto al material existente
  solo después de comprobar Docker vacío; incertidumbre de Docker conserva los
  tres ficheros.
- Contract del executor/context exige `certificatePath` exactamente
  `<certificateDirectory>/ca.pem` y prueba el mount readonly al path NSS fijo.
- Suite LAB, lint, typecheck y `git diff --check` pasan sin Docker real.

## Fuera de alcance

No guarda claves privadas CA, no retiene capturas ni tráfico y no instala un CA
en el sistema del host. No ejecuta Docker/Chromium ni habilita tráfico externo.
