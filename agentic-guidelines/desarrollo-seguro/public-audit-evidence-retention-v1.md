# Retención de originales de auditoría pública v1

> **Estado del piloto:** la purga de originales a 30 días queda aplazada porque
> el piloto no persiste originales. La retención de informes saneados se
> mantiene separada en 90 días. Véase
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance del incremento T08-E

Añadir una operación de limpieza al adaptador local de custodia para retirar
objetos cuyo `expiresAt` ya haya llegado. Esta pieza no agenda su propia
ejecución, no lee cuerpos para usuarios y no acredita borrado seguro del medio.
La orquestación periódica y el servicio aislado se definirán en otro incremento.

## Contrato

- La limpieza recibe una fecha UTC explícita para que su comportamiento sea
  determinista y comprobable; no acepta fechas inválidas.
- Solo considera runs y referencias UUID canónicas bajo el root configurado.
  Un nombre inesperado, symlink, sidecar ausente o metadata inválida detiene
  esa pasada con un resultado de integridad fallida; no se omite ni elimina
  evidencia cuya identidad o vencimiento no pueda verificarse.
- Antes de borrar un objeto valida permisos y estructura, identidad
  `runId`/`evidenceRef`, versión, fechas, tamaño y SHA-256 del cuerpo. Solo un
  objeto íntegro con `expiresAt <= now` puede eliminarse.
- El borrado elimina el directorio completo del objeto y verifica que ya no
  exista. Los directorios de run vacíos se eliminan después. No modifica
  informes históricos ni sus políticas de retención.
- La operación devuelve solo contadores seguros (`deletedArtifacts`,
  `retainedArtifacts`, `deletedRuns`) o un código categórico de fallo; nunca
  rutas, bytes, URLs o contenido del sidecar.
- Llamadas concurrentes en la misma instancia se serializan. Exclusión entre
  procesos y hosts es responsabilidad del proceso único de custodia y queda
  fuera de este adaptador.

## Aceptación T08-E

1. TDD demuestra conservación justo antes del vencimiento y borrado en el
   instante exacto y después de este.
2. No se elimina metadata o cuerpo corruptos, permisos inseguros, symlinks,
   nombres desconocidos ni directorios incompletos; se devuelve fallo seguro.
3. Se eliminan los runs vacíos y se conservan runs con artefactos vigentes.
4. Una segunda pasada no falla y devuelve cero eliminaciones.
5. Se prueban serialización local, respuesta sin rutas ni contenido y
   preservación de informes fuera del root de evidencia.
6. El paquete worker supera tests, contratos, typecheck, lint y build; el
   recorrido LAB-04 y las puertas SonarQube siguen pasando.

## Límites

Los tests locales verifican el comportamiento lógico en un directorio temporal
no cifrado. No prueban el programador, el servicio de custodia, permisos del
grupo de operaciones, el volumen dedicado ni borrado forense del dispositivo.

## Registro de retención por evidencia (decidido por el desarrollador, 2026-12-22; revisado 2026-12-23)

Alcance: aplicar el régimen de retención de Luna (LV5, `public-audit-v2-luna-vision.md`
§8 y §8.1) al único borrado real, `purgeExpired`. Sin el registro, el purgado solo miraba el
`expiresAt` fijo de 30 días del sidecar: borraría evidencia que sostiene un hallazgo publicado y no
respetaba una conservación excepcional.

### Decisiones vigentes

- **Tabla, no fichero (decidido por el desarrollador, 2026-12-23).** El registro vive en la tabla
  `public.ds_public_audit_evidence_retention` (migración `095_public_audit_evidence_retention.sql`).
  Sustituye al fichero `retention.json`, que no se escribió nunca en producción y se elimina.
  El sidecar `metadata.json` no cambia y conserva su `expiresAt` de captura (capturedAt + 30 días).
- **Atomicidad (2026-12-23).** La publicación del informe y el registro de sus evidencias se
  escriben en la misma transacción PostgreSQL: `PostgresPublicAuditV2ReportStore.publishV2UnderLease`
  abre `BEGIN`, ejecuta `ds_publish_public_audit_report_v2_under_lease`, después
  `ds_record_public_audit_evidence_publication_v1` y hace `COMMIT`; cualquier fallo hace `ROLLBACK`.
- **Asociación (2026-12-23).** La publicación recibe la lista de `evidenceRef` de quien publica. La
  base de datos valida que cada una está citada en el informe antes de crear sus registros. Una
  evidencia no citada rechaza la publicación entera. Lista vacía: no se crea ningún registro.
- **Clase derivada en el servidor (2026-12-23).** Quien publica no elige la clase:
  - `acreditado_publicado` si la evidencia la cita un hallazgo con `status = 'accredited'`;
  - `candidato_publicado` si la cita cualquier otra parte del informe, salvo el catálogo `evidence`;
  - rechazo si no la cita nada.
  Las citas son los valores de las claves `evidenceRef` y `evidenceRefs` del informe, excepto el
  catálogo `evidence` que las define.
- **Retirada (2026-12-23).** Solo marca `withdrawn_at` en el registro. El informe publicado no se
  modifica (sigue inmutable por trigger) y la evidencia retirada deja de servirse.
- **Conservación excepcional (2026-12-23).** `ds_place_public_audit_evidence_hold_v1` y
  `ds_lift_public_audit_evidence_hold_v1` son funciones internas auditadas, sin ruta ni pantalla. La
  vía de administración queda aplazada en `wanna-bes.md`.
- **Ausencia de registro (decidido por el desarrollador, 2026-12-22).** Si no hay fila, manda el
  `expiresAt` del sidecar (plazo de 30 días).
- **Retención de hallazgo publicado** (dictamen LH1 6.c). 90 días desde la publicación; la clase acreditada no amplía
  el plazo. Solo una conservación activa (reclamación, investigación, defensa de derechos o legal hold) lo suspende.

### Modelo de datos (migración 095)

- `ds_public_audit_evidence_retention`: clave `(run_id, evidence_ref)`. Columnas de publicación
  (`report_id`, `clase`, `published_at`, `withdrawn_at`) y de conservación (`hold_status` `active` o
  `lifted`, `hold_placed_at`, `hold_lifted_at`, `hold_reason`, `hold_legal_review_date`). Una fila sin
  publicación puede existir solo para una conservación. Las restricciones CHECK impiden estados
  incoherentes (retirada sin publicación, levantamiento sin motivo ni fecha de revisión).
- `ds_public_audit_evidence_retention_events`: registro de eventos `published`, `withdrawn`,
  `hold_placed` y `hold_lifted`. Es inmutable (trigger que rechaza `UPDATE` y `DELETE`).
- Funciones `SECURITY DEFINER`, con `EXECUTE` solo para `ds_worker`, y sin acceso directo a la tabla
  para ningún rol de runtime: `ds_record_public_audit_evidence_publication_v1`,
  `ds_withdraw_public_audit_evidence_v1`, `ds_place_public_audit_evidence_hold_v1`,
  `ds_lift_public_audit_evidence_hold_v1` y `ds_read_public_audit_evidence_retention_v1`.
- Cada transición escribe su evento en la misma transacción. Las fechas de retirada y de
  levantamiento usan el instante del servidor.

### Purgado

Para cada evidencia del run, después de validar el sidecar:
- sin fila: expiración = `expiresAt` del sidecar;
- con fila: expiración = `computePublicAuditLunaEvidenceRetentionV1` con la clase efectiva y la
  conservación, calculada por el módulo puro `public-audit-evidence-retention-expiry-v1.ts`.

Se borra solo si la expiración no es nula y `expiresAt <= now`. El purgado decide todo el run antes de
borrar nada. Una fila inválida hace fallar el purgado con `storage_integrity_failed`. Un fallo al
leer la fila hace fallar con `storage_unavailable`. En ambos casos no se borra nada.

### Criterios de aceptación

1. La publicación crea los registros en la misma transacción que el informe; si falla cualquiera de
   los dos, no queda ninguno de los dos (prueba PostgreSQL).
2. Una evidencia de la lista que el informe no cita rechaza la publicación y no deja nada escrito.
3. La clase se deriva del informe: acreditado si la cita un hallazgo acreditado, candidato si la cita
   otra parte, y nunca la elige quien publica.
4. Una evidencia publicada no se purga antes de publicación + 90 días, aunque su sidecar haya vencido.
5. Evidencia publicada, candidata o acreditada, retirada o no: se conserva hasta publicación + 90 días. El instante
   exacto cuenta. Decidido por el abogado ([`legal-dictamen-lh1.md`](legal-dictamen-lh1.md) 6.c y dictamen 34),
   sustituye a la decisión previa (12 y 36 meses tras la retirada).
6. Una conservación activa no permite purgar; levantada con fecha de revisión, la expiración es la
   posterior entre el vencimiento ordinario y la fecha de revisión.
7. Sin fila, el purgado usa el sidecar a 30 días.
8. Una fila corrupta o una transición inválida no borra nada del run.
9. Las transiciones quedan en el registro de eventos, que no admite modificación.
10. Las respuestas no contienen rutas, bytes ni contenido del registro.

### Límites

- El worker publica con lista vacía hasta que exista la escritura de evidencias en el flujo V2 (LV7).
  Hoy ninguna evidencia se asocia a un informe en producción.
- No hay ruta ni pantalla para retener, levantar ni retirar. Son funciones internas.
- Ninguna operación agenda el purgado.
- El borrado no es forense. El lock de purgado es local a la instancia.
- Una conservación no puede volver a colocarse tras su levantamiento (límite de MVP).
