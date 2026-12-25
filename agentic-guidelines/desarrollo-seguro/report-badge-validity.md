# Vigencia del sello verificable

Decisión del desarrollador (2026-12-25, «opción A»): sustituye a la duración
fija de 30 días del sello.

## Comportamiento

- Un sello emitido es válido mientras no se revoque y la certificación del
  dominio esté `active` con el informe certificado fresco.
- El sello no tiene vencimiento propio. La columna `expires_at` de
  `ds_report_badges` queda sin uso: los sellos nuevos la guardan a `NULL` y la
  verificación la ignora, también en los sellos emitidos antes de este cambio
  (incluidos los que ya habían superado sus 30 días).
- El sello no depende de que se conserve el informe con el que se emitió. La
  purga de informes no lo borra. `report_id` queda como dato histórico, sin
  clave foránea, y sigue siendo el que identifica el sello al revocarlo.
- La emisión no cambia: exige certificación `active` e informe certificado
  vigente.

## Límites

- Sin renovación: nada actualiza filas para alargar un sello. El rol `ds_api`
  conserva solo `UPDATE (revoked_at)`.
- Revocación, suspensión, informe no fresco, alias sin evidencia de
  redirección y origen no autorizado siguen ocultando el sello (fail closed).
- El código `badge_expired` se mantiene para un token desconocido o mal
  formado: el widget y la página de verificación ya lo interpretan.
- La respuesta de emisión deja de incluir `expiresAt`.
- Los sellos ya borrados en cascada por una purga no se recuperan.

## Criterios de aceptación

Contra PostgreSQL 19:

1. Un sello con 31 días de antigüedad, con certificación activa e informe
   fresco, verifica como `verified`.
2. Tras purgar el informe de emisión, verifica con el informe certificado
   actual y se puede revocar con el `report_id` de emisión.
3. Revocado o con certificación suspendida, no verifica.
4. `ds_api` no puede modificar `expires_at`.

La migración es `114_report_badge_without_expiry`.
