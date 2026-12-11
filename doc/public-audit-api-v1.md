# API público de auditoría v1

El API dedicado admite análisis públicos con autorización expresa y una URL
HTTP(S) sin credenciales ni fragmentos. Valida que el hostname de la URL
corresponda al dominio de la ruta; el cliente no puede escoger perfil u
opciones de captura.

Las respuestas de admisión llevan el dominio normalizado, UUID de trabajo y
estado `queued` o `running`. La consulta del trabajo limita su progreso al
contrato versionado existente y exige UUID de informe cuando termina. El
historial es por dominio, acepta hasta doce resultados, requiere fechas UTC
canónicas y orden descendente, y solo contiene resumen de estado y nota
numérica opcional. Los parsers rechazan campos desconocidos para impedir que
datos brutos o secretos se incorporen accidentalmente.

El controller HTTP y sus adaptadores PostgreSQL dedicados están compuestos en
`DevelopmentSecurityApiModule`, pero permanecen desactivados de forma
predeterminada. Para habilitarlos en un entorno de desarrollo se puede arrancar
el API con `DS_PUBLIC_AUDIT_V1_ENABLED=true`; solo entonces se monta
`/api/desarrollo-seguro/v1/public-audit`. El flag ausente o `false` deja esas
rutas fuera del módulo. Otro valor detiene el arranque con un error de
configuración estable.

La admisión usa la función `ds_enqueue_public_audit` y las lecturas usan los
stores dedicados de jobs e informes mediante el rol API existente. El estado
proyecta solo campos públicos allowlisted; el historial queda limitado a doce
resultados por hostname. Este cableado no registra ni inicia todavía el worker
público. Mantén el flag desactivado hasta que la composición Worker y el
recorrido completo hasta informe e interfaz pasen sus gates. Los informes
históricos, el scheduler, certificación y sello, la API legacy y la auditoría
privada conservan sus rutas y comportamiento.

La solicitud solo acepta la raíz HTTPS del hostname solicitado
(`https://<hostname>/`); rechaza paths, query y fragmento para que la API no
amplíe el objetivo de captura.

Los informes nuevos usan la retención pública vigente: purga por inactividad a
30 días y purga general a 90 días. El tráfico bruto no se guarda.

## Lectura de informes V1 y V2

`GET /public-audit/reports/:reportId` conserva la respuesta completa de los
informes V1 históricos. Para un informe nuevo V2 devuelve el DTO `report`
validado; el Run y los hechos de captura guardados para verificación interna no
forman parte de la respuesta. Ambas versiones usan `Cache-Control: no-store` y
el mismo guard de rate limit.

`GET /public-audit/domains/:hostname/history` mantiene hasta doce filas del
hostname exacto, ordenadas por fecha descendente. V1 y V2 se resumen con los
mismos campos: `reportId`, `hostname`, `profileVersion`, `status`,
`completedAt` y `score`. No se devuelve el documento completo ni el agregado
de persistencia en esta ruta.

Core publica un catálogo causal versionado y compartido por los productores y
lectores. `public-audit-fact-grouping-v1` permite actualmente la referencia
`requested_url_unavailable_404_v1`, cuya regla de dominio acredita un 404
terminal de la URL solicitada. El API revalida los informes persistidos contra
esa allowlist; las referencias y versiones desconocidas fallan de forma
cerrada con `public_audit_storage_unavailable`.

La allowlist confirma que una referencia está registrada, no que un grupo
concreto satisfaga su relación causal. El Worker debe validar la evidencia
tipada antes de publicar; la API no sustituye ese gate ni vuelve a acreditar
evidencia. La composición productiva del Worker sigue pendiente. Mantén el flag
desactivado hasta completar el recorrido público de extremo a extremo.

Prueba del contrato:

```sh
pnpm --filter @desarrolloseguro/api test
```
