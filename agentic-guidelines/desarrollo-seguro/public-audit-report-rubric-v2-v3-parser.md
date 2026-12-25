# Parser de informes: rúbrica V2 y V3 (SEC4P)

Estado: spec de la fase «parser primero» (SEC4P). Sin productor: ningún informe nuevo emite todavía `public-audit-rubric-v3`.

## Reglas

1. El parser de informes publicados (`core/src/public-audit-published-report-v2.ts`) acepta `rubricVersion` `public-audit-rubric-v2` y `public-audit-rubric-v3`. Cualquier otra versión se rechaza.
2. Cada informe se recalcula solo con la versión que lleva escrita (despacho por `rubricVersion`). Un informe V2 usa `calculatePublicAuditRubricV2`; un informe V3 usa `calculatePublicAuditRubricV3`.
3. La V2 no cambia. Los informes publicados no se recalculan con otra versión.
4. Con filas de evidencia no compartidas, V3 da la misma nota que V2 (criterio de la prueba «SEC4P»).
5. La etiqueta de nota del presentador web (`score-basis-presenter.ts`) trata V2 y V3 igual.

## Criterios de aceptación

- Prueba roja antes del código: `core/src/public-audit-published-report-v2.spec.ts`, caso «SEC4P» (falla con `public_audit_public_report_v2_invalid`, log en `lote2/rojo/SEC4P.log`).
- Prueba verde después: mismo caso en verde, sin cambios en los demás casos del spec.

## Rollback

Revertir el commit de SEC4P. Como ningún productor emite V3 en esta fase, revertir no afecta a informes publicados ni a los que ya lee el parser desplegado.

## Referencia

Texto de los dictámenes 31 y 33 y de la Consulta 30 (copia literal): `legal-dictamen-31-33-consulta-30.md` en esta misma carpeta.
