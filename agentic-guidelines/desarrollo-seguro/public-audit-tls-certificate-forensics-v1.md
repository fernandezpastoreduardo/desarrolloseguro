# Evidencia interna del certificado TLS (TLS-E)

## Estado

**Solo uso interno.** Este registro no se publica: no entra en la API pública, en el informe público, en la interfaz ni en el contrato de evidencias que consume V2 para publicar hallazgos. Su único destino es una tabla interna (`ds_tls_certificate_forensics`) ligada al trabajo de auditoría, escrita por el worker y purgada por el planificador de retención.

El tope técnico de 50 del dictamen 24 §1.3 **sigue sin aplicarse**: este registro aporta hechos para comprobar sus condiciones, pero no las acredita por sí solo.

## Objetivo

Que, cuando la validación estricta del certificado falla, quede constancia técnica mínima y reproducible de qué se observó, sin guardar nada que no sea necesario para verificar después la causa, durante un plazo fijo de 90 días.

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

## Persistencia interna

Decisión del desarrollador (2026-12-24): el registro se persiste en una tabla propia, ligada al trabajo, con purga a 90 días por el planificador de retención existente.

### Tabla `public.ds_tls_certificate_forensics` (migración 100)

- `id uuid` (predeterminado `gen_random_uuid()`), `job_id uuid NOT NULL REFERENCES public.ds_public_audit_jobs(id) ON DELETE CASCADE`.
- Una columna por campo de la tabla de hechos (`host`, `observed_at`, `expires_at`, `authorization_error_code`, `derived_category`, `leaf_sha256`, `leaf_common_name`, `leaf_subject_alt_names text[]`, `leaf_issuer_common_name`, `leaf_issuer_organization`, `leaf_valid_from`, `leaf_valid_to`, `chain_sha256 text[]`, `trust_store`).
- Restricciones en la base de datos: `expires_at = observed_at + 2160 horas`; huellas con formato `AA:BB:…`; cadena de 1 a 10 huellas con la primera igual a `leaf_sha256`; código con formato de código Node; `derived_category` y `trust_store` dentro de sus conjuntos cerrados; SAN de hasta 100 entradas.
- Índice por `expires_at` para la purga.
- Sin privilegios para `PUBLIC`.

### Roles y GRANT mínimos

- **Escritor (`ds_worker`):** solo `INSERT` sobre la tabla. Sin `SELECT`, `UPDATE` ni `DELETE`, y sin `EXECUTE` de la función de purga.
- **Purgador (`ds_retention`):** solo `EXECUTE` de `public.ds_purge_tls_certificate_forensics_v1(p_now timestamptz) RETURNS integer`. Función `SECURITY DEFINER` que borra únicamente las filas con `expires_at <= p_now`. Sin acceso directo a la tabla. Se concede en el aprovisionamiento de producción, que es el que crea `ds_retention`.
- **Lectura y API (`ds_read`, `ds_api`):** ningún privilegio sobre la tabla ni sobre la función.
- `ds_migrator` mantiene la propiedad de la tabla y de la función; el aprovisionamiento de desarrollo solo concede a `ds_worker` el `INSERT`.

### Purga

- `runRetentionScheduler` (en `retention-scheduler.ts`) ejecuta en cada ciclo la purga de estos registros junto a las purgas existentes, pasando el instante actual.
- Una fila observada hace 89 días sigue presente; una observada hace 91 días se elimina.

### Escritura

- La escritura recibe un registro ya construido por `buildTlsCertificateForensicsV1` y un identificador de trabajo válido. Un registro malformado o un trabajo inexistente provocan error explícito; no se rellenan valores por defecto.
- El fallo al escribir no tumba el análisis: el observador lo registra con el código `tls_certificate_forensics_store_failed` por el canal de diagnóstico, sin ningún dato del certificado, y devuelve la evidencia pública igual que sin receptor.

## Reglas de implementación

1. El registro se construye solo con los campos de la tabla. Cualquier otro campo de entrada se rechaza al construirlo.
2. Huellas malformadas, fechas no válidas, host vacío o una cadena que no empieza por la hoja provocan error; no se sustituyen por valores por defecto. Un límite de 10 certificados en la cadena y de 100 entradas SAN evita registros sin tope.
3. La categoría derivada usa la misma tabla que `transport-v1-certificate-failure-reason.ts`.
4. La evidencia publicada de la sonda (`TransportV1ProbeResult.evidence`) no cambia: solo añade `certificateFailureReason`, como antes.
5. El receptor puede devolver una promesa. El observador la espera y, si falla, no propaga el error.

## Pruebas de aceptación

1. Rojo → verde con certificados sintéticos generados en el test con `openssl` (CA propia, hoja válida, caducada, autofirmada, con nombre no coincidente). Ninguna conexión sale del equipo: el servidor TLS escucha en `127.0.0.1`.
2. Para cada caso, la huella SHA-256 registrada coincide con la que calcula `openssl x509 -fingerprint -sha256`, y la categoría y el código coinciden con Node.
3. La cadena presentada se registra por huella en orden hoja → raíz.
4. La salida pública de la sonda no contiene huellas, CN, SAN ni emisor: el receptor interno es el único que los recibe.
5. Sin receptor inyectado, la sonda se comporta exactamente como antes.
6. Un registro con datos malformados falla con error explícito.
7. Migración 100 aplicada dos veces sin error y con una sola fila en el registro de migraciones.
8. Purga a 90 días: 89 días se conservan y 91 días se eliminan; el planificador la invoca en cada ciclo.
9. Permisos negativos: `ds_worker` no puede leer, actualizar ni borrar; `ds_retention` no puede leer ni borrar directamente; `ds_api`, `ds_read` y `ds_migrator` sin acceso a la tabla ni a la función de purga.
10. Ningún endpoint de API, informe ni interfaz lee la tabla: la prueba de contrato lo verifica.
11. Un fallo de escritura no interrumpe la observación y deja solo el código `tls_certificate_forensics_store_failed` en el diagnóstico.

## Límites

- Las pruebas no cubren un almacén real de producción ni el borrado físico al vencer el plazo en un entorno desplegado.
- **Cableado pendiente.** El observador que produce el registro se ejecuta en el proceso de broker de egreso (`transport-v1-egress-broker-child.ts`), que no tiene acceso a la base de datos. El worker solo recibe la evidencia pública por IPC (`transport-v1-egress-ipc.ts` → `transport-v1-executor-child.ts`). Llevar el registro al worker exige ampliar ese protocolo, y el identificador del trabajo tampoco viaja hoy hasta el broker. Hasta que se decida ese cambio, ningún camino de producción llama al receptor, y el registro no se guarda.
- El tope técnico de 50 sigue sin aplicarse y queda pendiente hasta que los hechos reproducidos en el host examinado permitan acreditar sus condiciones.
