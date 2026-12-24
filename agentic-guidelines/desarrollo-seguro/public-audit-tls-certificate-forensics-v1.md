# Evidencia interna del certificado TLS (TLS-E)

## Estado

**Solo uso interno.** Este registro no se publica: no entra en la API pública, en el informe público, en la interfaz ni en el contrato de evidencias que consume V2 para publicar hallazgos. Su único destino es un receptor interno inyectado en la sonda. Los hallazgos técnicos siguen rigiéndose por `public-audit-v2-tls-verification-diagnosis.md` y por el dictamen 24 §1.

El tope técnico de 50 del dictamen 24 §1.3 **sigue sin aplicarse**: este registro aporta hechos para comprobar sus condiciones, pero no las acredita por sí solo.

## Objetivo

Que, cuando la validación estricta del certificado falla, quede constancia técnica mínima y reproducible de qué se observó, sin guardar nada que no sea necesario para verificar después la causa.

## Hechos registrados

Cada registro corresponde a una observación de la sonda `transport-v1` con el diagnóstico de certificado activo (solo cuando el handshake estricto devuelve `tls_certificate_invalid`).

| Campo | Contenido |
|---|---|
| `host` | Nombre de host examinado, tal como se pidió a la sonda. |
| `observedAt` | Fecha y hora UTC (ISO 8601) de la observación. |
| `expiresAt` | `observedAt` + 90 días. Fecha límite de conservación (ver Retención). |
| `authorizationErrorCode` | Código original de Node (`socket.authorizationError`), sin traducir. |
| `derivedCategory` | `expired`, `self_signed`, `hostname_mismatch`, `not_verifiable` o `null` si el código no está en la tabla de categorías. Nunca se infiere. |
| `leaf.sha256` | Huella SHA-256 del certificado hoja, formato `AA:BB:…` (32 bytes). |
| `leaf.commonName` | CN del sujeto de la hoja, o `null` si no consta. |
| `leaf.subjectAltNames` | Entradas SAN de la hoja tal como las devuelve Node (`DNS:…`, `IP Address:…`). Lista vacía si no hay. |
| `leaf.issuerCommonName` / `leaf.issuerOrganization` | CN y O del emisor de la hoja, o `null`. |
| `leaf.validFrom` / `leaf.validTo` | Fechas de validez en ISO 8601 UTC, o `null` si el formato no puede interpretarse. |
| `chainSha256` | Huellas SHA-256 de la cadena **tal como la presentó el servidor**, de la hoja a la raíz (máximo 10). |
| `trustStore` | `node_default_root_store` o `custom_ca_bundle`: el almacén con el que el handshake de diagnóstico valida. |

### Almacén de confianza

El handshake de diagnóstico usa la misma opción `ca` que el handshake estricto. Así, la categoría y el almacén registrado describen la misma validación. Sin `ca` configurada, el almacén es el de Node (`node_default_root_store`); con ella, `custom_ca_bundle`.

## Lo que no se registra

- PEM ni DER de ningún certificado, clave pública, número de serie ni extensiones distintas de SAN.
- IP remota, cabeceras, cookies, cuerpo de respuesta ni rutas.
- Cualquier dato de terceros o de usuarios: solo nombres de host y metadatos de certificado.

## Retención

- Plazo máximo: **90 días** desde `observedAt`. `expiresAt` es el límite; un almacén futuro debe eliminar registros con `expiresAt <= ahora`.
- Este incremento **no crea tabla ni migración**: no persiste nada. El receptor es inyectable y, mientras el broker no lo inyecte, el registro no se guarda. Cualquier persistencia futura requiere una decisión explícita y, si necesita tabla, la migración que corresponda (097 ya está usada y 098 está reservada para T7).
- La conservación de originales de captura (30 días, `public-audit-evidence-retention-v1.md`) no se amplía con este registro.

## Reglas de implementación

1. El registro se construye solo con los campos de la tabla. Cualquier otro campo de entrada se rechaza al construirlo.
2. Huellas malformadas, fechas no válidas, host vacío o una cadena que no empieza por la hoja provocan error; no se sustituyen por valores por defecto. Un límite de 10 certificados en la cadena y de 100 entradas SAN evita registros sin tope.
3. La categoría derivada usa la misma tabla que `transport-v1-certificate-failure-reason.ts`.
4. La evidencia publicada de la sonda (`TransportV1ProbeResult.evidence`) no cambia: solo añade `certificateFailureReason`, como antes.

## Pruebas de aceptación

1. Rojo → verde con certificados sintéticos generados en el test con `openssl` (CA propia, hoja válida, caducada, autofirmada, con nombre no coincidente). Ninguna conexión sale del equipo: el servidor TLS escucha en `127.0.0.1`.
2. Para cada caso, la huella SHA-256 registrada coincide con la que calcula `openssl x509 -fingerprint -sha256`, y la categoría y el código coinciden con Node.
3. La cadena presentada se registra por huella en orden hoja → raíz.
4. La salida pública de la sonda no contiene huellas, CN, SAN ni emisor: el receptor interno es el único que los recibe.
5. Sin receptor inyectado, la sonda se comporta exactamente como antes.
6. Un registro con datos malformados falla con error explícito.

## Límites

- Las pruebas no cubren un almacén real ni el borrado físico al vencer el plazo.
- No se ha decidido todavía dónde se persistirá el registro en producción; esa decisión sigue abierta y se reporta.
- El tope técnico de 50 sigue sin aplicarse y queda pendiente hasta que los hechos reproducidos en el host examinado permitan acreditar sus condiciones.
