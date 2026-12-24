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
| `hostCertificateRelation` | `covered` o `not_covered`: si los nombres de la hoja cubren el host examinado, con la misma regla que Node (`tls.checkServerIdentity`), sea cual sea el código de error informado. |
| `leaf.commonName` | CN del sujeto, **solo con `not_covered`**; en otro caso `null`. |
| `leaf.subjectAltNames` | Entradas SAN `DNS:…`, **solo con `not_covered`**; en otro caso lista vacía. |
| `leaf.issuerCommonName` / `leaf.issuerOrganization` | CN y O del emisor de la hoja, o `null`. |
| `leaf.validFrom` / `leaf.validTo` | Fechas de validez en ISO 8601 UTC, o `null` si el formato no puede interpretarse. |
| `chainSha256` | Huellas SHA-256 de la cadena **tal como la presentó el servidor**, de la hoja a la raíz (máximo 10). |
| `trustStore` | `node_default_root_store` o `custom_ca_bundle`: el almacén con el que el handshake de diagnóstico valida. |

### Almacén de confianza

El handshake de diagnóstico usa la misma opción `ca` que el handshake estricto. Así, la categoría y el almacén registrado describen la misma validación. Sin `ca` configurada, el almacén es el de Node (`node_default_root_store`); con ella, `custom_ca_bundle`.

## Conservación selectiva a 90 días (decidido por el abogado, dictamen 32)

- **Se conserva:** host examinado, huella SHA-256, emisor, fechas de validez y relación host–certificado.
- **CN y SAN:** solo cuando son relevantes para demostrar una discrepancia o hallazgo, es decir, cuando la hoja no cubre el host. Si lo cubre (caducado, autofirmado, cadena no verificable), no se guardan. De los SAN solo las entradas `DNS:`; las de IP, correo, URI u otro tipo nunca.
- **No se guardan por defecto:** número de serie, IP, cabeceras completas ni SAN irrelevantes.
- **Huellas (hashes) de nombres:** solo serían evidencia adicional, nunca la única. Hoy no se guarda ninguna.
- **Acceso y publicación:** fuera de la API y del informe público; acceso controlado (ningún rol de aplicación puede leer la tabla).
- **Borrado:** a los 90 días, salvo reclamación. **La excepción por reclamación no está implementada** (véase Límites).
- La regla se aplica en el resumen del certificado (broker), se revalida en `buildTlsCertificateForensicsV1` (canal y almacén) y la impone un `CHECK` de la migración 100.
- El emisor se conserva siempre: en un certificado autofirmado coincide con el sujeto.

## Lo que no se registra

- PEM ni DER de ningún certificado, clave pública, número de serie ni extensiones distintas de SAN.
- IP remota, cabeceras, cookies, cuerpo de respuesta ni rutas.
- Cualquier dato de terceros o de usuarios: solo nombres de host y metadatos de certificado.

## Persistencia interna

Decisión del desarrollador (2026-12-24): el registro se persiste en una tabla propia, ligada al trabajo, con purga a 90 días por el planificador de retención existente.

### Tabla `public.ds_tls_certificate_forensics` (migración 100)

- `id uuid` (predeterminado `gen_random_uuid()`), `job_id uuid NOT NULL REFERENCES public.ds_scan_jobs(id) ON DELETE CASCADE`. El trabajo ligado es el que reclama y completa `ScanJobProcessor` (`ds_scan_jobs`, migración 001). Antes apuntaba a `ds_public_audit_jobs`, que el procesador nunca usa: habría rechazado cada inserción real por clave externa. Corregido en la misma migración 100, todavía sin publicar.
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

- La escritura la hace `ScanJobProcessor` (proceso de confianza, con acceso a la BD) con el `jobId` que él mismo reclamó. `PostgresTlsCertificateForensicsStore.save` recibe un registro ya construido por `buildTlsCertificateForensicsV1`. Un registro malformado o un trabajo inexistente provocan error explícito; no se rellenan valores por defecto.
- La escritura ocurre **después** de completar el análisis (`completeScan` correcto). Así un reintento del trabajo nunca duplica el registro.
- El fallo al escribir no cambia el resultado del análisis: el procesador emite el evento `tls_certificate_forensics_store_failed` con `jobId` y sin ningún dato del certificado ni del host.

## Canal del ejecutor (decisión del desarrollador, 2026-12-24)

El registro sale del broker de egreso (sin BD, dentro del sandbox) por el mismo canal que `hstsPolicy`/`transportHsts`, con estas reglas:

1. **Forma de entrada:** `parseTlsCertificateForensicsWireV1` acepta exactamente los campos del registro sin `expiresAt`. Cualquier clave extra (incluido `jobId`, `pem`, IP remota) se rechaza. Tipos y tamaños: host ≤ 256; cadena de 1 a 10 huellas que empieza por la hoja; SAN ≤ 100; textos ≤ 256; código de error con formato de código Node.
2. **El jobId no lo pone el sandbox.** Ningún punto de paso lo añade ni lo acepta: el procesador de confianza lo toma de la reclamación. Además, el `host` del registro debe ser exactamente el host del trabajo reclamado; si no coincide, no se guarda (evita colgar un certificado de un host ajeno en el trabajo de otro).
3. **Puntos de paso:** la sonda `tls` lo devuelve en `certificateForensics` (broker → IPC → ejecutor). El protocolo del ejecutor (`parseExecutorResult`) lo acepta solo en `transport-v1` como `tlsCertificateForensics`.
4. **Descarte contado, no silencioso (norma 23):** un registro que no cumple la forma no tumba la sonda ni el análisis, pero no desaparece en silencio. `readTlsCertificateForensicsWireV1` devuelve `accepted` o `rejected` con un motivo de un conjunto cerrado: `not_plain_object`, `unexpected_field` (clave extra, incluido `jobId`, `pem` o IP remota) o `invalid_value` (tipo, tamaño, formato o cadena que no empieza por la hoja). El motivo viaja como `certificateForensicsRejection` por broker → IPC → observador/ejecutor → `tlsCertificateForensicsRejection` del resultado interno, y el procesador lo cuenta con el evento `tls_certificate_forensics_record_rejected` (`jobId` y `rejection`). Nunca viajan el valor rechazado, el nombre del campo, el host ni datos del certificado. Un motivo fuera del conjunto cerrado en el canal se trata como `invalid_value` en el broker y como error de respuesta en el ejecutor.
5. **Fuera del resultado persistido:** el procesador separa `tlsCertificateForensics` antes de `completeScan`; nunca entra en `checks`, `metrics`, evidencia ni API.
6. **Sin permisos nuevos:** el broker sigue sin credenciales de BD, sin redes ni montajes nuevos; el sandbox no escribe nada fuera del canal de resultado.

## Reglas de implementación

1. El registro se construye solo con los campos de la tabla. Cualquier otro campo de entrada se rechaza al construirlo.
2. Huellas malformadas, fechas no válidas, host vacío o una cadena que no empieza por la hoja provocan error; no se sustituyen por valores por defecto. Un límite de 10 certificados en la cadena y de 100 entradas SAN evita registros sin tope.
3. La categoría derivada usa la misma tabla que `transport-v1-certificate-failure-reason.ts`.
4. La evidencia publicada de la sonda (`TransportV1ProbeResult.evidence`) no cambia: solo añade `certificateFailureReason`, como antes.
5. El observador no escribe nada: devuelve el registro en `certificateForensics` de la sonda `tls`. Un registro mal formado o un fallo al resumir el certificado devuelve `certificateForensicsRejection` y registra solo `tls_certificate_forensics_record_rejected` con su motivo.
6. El diagnóstico (causa, registro y gasto del handshake adicional) se conserva también cuando la sonda `tls` comprueba las versiones del protocolo, que es la configuración del perfil `transport-v1`.

## Pruebas de aceptación

1. Rojo → verde con certificados sintéticos generados en el test con `openssl` (CA propia, hoja válida, caducada, autofirmada, con nombre no coincidente). Ninguna conexión sale del equipo: el servidor TLS escucha en `127.0.0.1`.
2. Para cada caso, la huella SHA-256 registrada coincide con la que calcula `openssl x509 -fingerprint -sha256`, y la categoría y el código coinciden con Node.
3. La cadena presentada se registra por huella en orden hoja → raíz.
4. La salida pública de la sonda (`evidence`) no contiene huellas, CN, SAN ni emisor; el registro solo viaja en `certificateForensics` y en `tlsCertificateForensics` del resultado interno, y nunca llega a `checks`, métricas ni API.
5. Si la sonda no tiene diagnóstico de certificado activo, no devuelve ningún registro.
6. Un registro con datos malformados falla con error explícito.
7. Migración 100 aplicada dos veces sin error y con una sola fila en el registro de migraciones.
8. Purga a 90 días: 89 días se conservan y 91 días se eliminan; el planificador la invoca en cada ciclo.
9. Permisos negativos: `ds_worker` no puede leer, actualizar ni borrar; `ds_retention` no puede leer ni borrar directamente; `ds_api`, `ds_read` y `ds_migrator` sin acceso a la tabla ni a la función de purga.
10. Ningún endpoint de API, informe ni interfaz lee la tabla: la prueba de contrato lo verifica.
11. Un fallo de escritura no cambia el resultado del análisis y deja solo el evento `tls_certificate_forensics_store_failed` con el `jobId`.
12. Canal hostil: un registro con `jobId` inyectado, campos extra, tipos erróneos, tamaños excesivos o cadena que no empieza por la hoja no tumba el análisis y se cuenta con su motivo cerrado, sin contenido (pruebas `transport-v1-tls-forensics-channel.spec.ts`, `transport-v1-egress-broker.tls-forensics.spec.ts`, `transport-v1-egress-ipc.spec.ts`, `parseTlsCertificateForensicsWireV1`, `readTlsCertificateForensicsWireV1` y `scan-job-processor.tls-forensics.spec.ts`).
13. Recorrido integrado en PostgreSQL 19: procesador real + almacén real reclaman un trabajo de `ds_scan_jobs`, completan el análisis y dejan una fila ligada a ese `jobId`; un `jobId` del ejecutor no llega a la tabla (`scan-job-processor.tls-forensics.postgres.spec.ts`).
14. Un análisis `transport-v1` con certificado inválido se completa: la base de datos admite la causa cerrada `certificateFailureReason` en `DS-TLS-01` (migración 100), la vista pública no la expone y el registro queda ligado al trabajo (`scan-job-processor.tls-forensics.postgres.spec.ts`).
15. Salto IPC: la sonda `tls` atraviesa el socket del broker con el registro íntegro o con su motivo de descarte, y la evidencia sigue vacía (`transport-v1-egress-ipc.spec.ts`).

## Límites

- Las pruebas no cubren un almacén real de producción ni el borrado físico al vencer el plazo en un entorno desplegado.
- El registro lo produce el observador dentro del broker de egreso (sin BD) y llega al proceso de confianza por el canal del ejecutor descrito arriba. El broker sigue sin credenciales de BD y no se amplían permisos, redes ni montajes.
- Las pruebas de la sonda usan certificados sintéticos en loopback; no se ha probado contra ningún host real.
- **Reclamación:** la purga borra todo lo caducado. Conservar un registro por una reclamación exige un mecanismo nuevo (retención marcada por fila, con motivo, fecha de revisión legal, rol autorizado y purga que la respete); está pendiente de decisión y no se ha implementado. La especificación propuesta para ese mecanismo, unificada con los informes con evidencia y con el hold de logs, está en [`legal-hold-evidence-v1.md`](legal-hold-evidence-v1.md) (estado: pendiente de dictamen y de decisiones del desarrollador).
- El tope técnico de 50 sigue sin aplicarse y queda pendiente hasta que los hechos reproducidos en el host examinado permitan acreditar sus condiciones.
