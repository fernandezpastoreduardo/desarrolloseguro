# Proyecciones y acceso a evidencia pública v1

El contrato separa tres clases de referencia. El tráfico original solo puede
consultarlo `authorized_staff` y su manifiesto debe caducar exactamente 30 días
después de la captura. La evidencia saneada puede leerla el personal autorizado
y Luna. La proyección `public_report` es la única que admite lectura pública.

Los lectores se derivan de la clase; un payload no puede añadirse permisos. Las
referencias son UUID opacos y el esquema rechaza bytes, rutas y campos extra.
Las referencias saneadas y públicas son distintas del identificador del
original. El historial de informes conserva su política propia.

Este módulo define contratos, no el control de acceso de infraestructura. Se
ha decidido usar un volumen cifrado dedicado, con lectura humana por el grupo
Linux `ds-audit-evidence-readers` mediante herramienta auditada. Esta frontera
aún no está implementada en producción. El parser no lee tráfico ni envía
contenido a Luna.

La implementación se desarrolló con TDD: prueba inicial roja por módulo
ausente y cinco casos dirigidos en verde. La suite Core pasó con 695 pruebas;
typecheck, lint y build de workspace también pasaron. SonarQube Community local
marcó `QUALITY GATE STATUS: PASSED`. Estas comprobaciones no acreditan todavía
control de acceso ni persistencia en producción.

El esquema y sus límites están en
[`public-audit-evidence-projections-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-evidence-projections-v1.md).
