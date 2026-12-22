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

## Registro de retención por evidencia (decidido por el desarrollador, 2026-12-22)

Alcance: aplicar el régimen de retención de Luna (LV5, `public-audit-v2-luna-vision.md`
§8 y §8.1) al único borrado real, `purgeExpired`. Antes, el purgado solo miraba el
`expiresAt` fijo de 30 días del sidecar: borraría evidencia que sostiene un hallazgo
publicado y no respetaba una conservación excepcional. Esta sección lo corrige. No
crea servicio, agenda ni transporte.

### Decisiones

- **Sidecar inmutable.** `metadata.json` no cambia y conserva su `expiresAt` de
  captura (capturedAt + 30 días). Sigue siendo la verificación de integridad.
- **Registro de retención aparte.** Cada evidencia puede tener un fichero
  `retention.json` dentro de su directorio, `0600`, con el estado de retención.
  Solo lo escriben las operaciones auditadas del store (sección «Operaciones»).
- **Ausencia de registro.** Si no hay `retention.json`, el purgado usa el
  `expiresAt` del sidecar (plazo de 30 días). Decisión del desarrollador,
  2026-12-22: va contra la recomendación del agente de retener, pero se acepta.
- **Mitigación obligatoria.** Toda operación que publica, retira o coloca una
  conservación escribe el registro de forma atómica (fichero temporal y `rename`)
  dentro de la misma operación. Un registro ausente solo puede darse en
  evidencias que nunca se publicaron ni se retuvieron.
- **Retención de hallazgo publicado.** Con registro y sin retirada, la expiración
  es nula: no se purga. Un registro con conservación activa tampoco se purga.

### Contenido de `retention.json`

```
{
  "policyVersion": "public-audit-evidence-retention-record-v1",
  "runId": <UUID>,
  "evidenceRef": <UUID>,
  "publication": null | { "clase": "candidato_publicado" | "acreditado_publicado",
                          "publishedAt": <instante UTC>, "withdrawnAt": <instante UTC> | null },
  "hold": null | <PublicAuditLunaLegalHoldV1>
}
```

`publication` y `hold` no son ambos null al escribir el registro. Sin publicación,
la clase efectiva es `sin_hallazgo` con `capturedAt` del sidecar. La validación de
cada estado reutiliza `computePublicAuditLunaEvidenceRetentionV1`.

### Operaciones (store)

1. `recordPublication({ runId, evidenceRef, clase, publishedAt })`: exige que no haya
   publicación previa; `publishedAt` no antes de `capturedAt`.
2. `recordWithdrawal({ runId, evidenceRef, withdrawnAt })`: exige publicación sin
   retirar; `withdrawnAt` no antes de `publishedAt`.
3. `placeLegalHold({ runId, evidenceRef, placedAt })`: exige que no haya hold
   registrado. No se re-coloca tras levantar (límite de MVP).
4. `liftLegalHold({ runId, evidenceRef, liftedAt, reason, legalReviewDate })`:
   exige hold activo; usa `liftPublicAuditLunaLegalHoldV1`.

Cada operación devuelve `{ status: "recorded" }` o `{ status: "rejected", reasonCode }`
con código categórico. Nunca devuelve rutas ni contenido. Se serializa con el lock
del run.

### Purgado

Para cada evidencia del run, después de validar el sidecar:
- sin `retention.json`: expiración = `expiresAt` del sidecar;
- con `retention.json`: expiración = `computePublicAuditLunaEvidenceRetentionV1` con la
  clase efectiva y el hold.

Se borra solo si la expiración no es nula y `expiresAt <= now`. Un `retention.json`
corrupto, con permisos inseguros o con transición inválida hace fallar el purgado
con `storage_integrity_failed` antes de borrar nada del run. El inventario del run
admite `retention.json` como tercer hijo válido; el temporal de escritura
(`retention.json.<uuid>.tmp`) que quede tras un fallo también hace fallar el purgado
de forma segura.

### Criterios de aceptación

1. Publicar escribe `retention.json` atómicamente; un fallo a mitad no deja registro
   parcial visible.
2. Una evidencia publicada sin retirar no se purga, aunque su sidecar haya vencido.
3. Retirada de un candidato: se conserva hasta retirada + 12 meses y se purga
   después (instante exacto incluido).
4. Retirada de un acreditado: retirada + 36 meses.
5. Con hold activo no se purga; levantado con fecha de revisión, la expiración es la
   posterior entre el vencimiento ordinario y la fecha de revisión.
6. Sin registro, el purgado usa el sidecar a 30 días (decisión de 2026-12-22).
7. Un registro corrupto o una transición inválida no borra nada del run.
8. Las respuestas no contienen rutas, bytes ni contenido del registro.

### Límites

No cablea la operación de publicación ni de retirada en la captura. No agenda el
purgado. El borrado sigue sin ser forense y el lock es local a la instancia.
