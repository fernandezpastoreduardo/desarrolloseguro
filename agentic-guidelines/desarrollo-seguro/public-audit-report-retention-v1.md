# Retención de informes públicos v1 (R1)

> Estado: migraciones 102 (trabajo conserva su fila) y 105 (resumen público, huella y purgas). La 104 es de nodo/HN.
> Fuentes: [`legal-dictamen-34.md`](legal-dictamen-34.md) A1, [`legal-dictamen-35.md`](legal-dictamen-35.md) punto 1
> (prevalece), [`legal-dictamen-lh1.md`](legal-dictamen-lh1.md) 6.b y 6.c (prevalece) y decisión del desarrollador de
> 2026-12-24 (opción a: el enlace sigue vivo como resumen).

## Régimen: qué devuelve el enlace de un informe

La edad se cuenta desde `completed_at` y se evalúa **al leer**, sin depender de que la purga diaria haya corrido.

| Edad | Sustituido | Hold activo | Enlace público |
|---|---|---|---|
| ≤ 90 días | indiferente | indiferente | informe completo |
| > 90 días y ≤ 12 meses | no | indiferente | solo resumen |
| > 90 días | sí | indiferente | no encontrado |
| > 12 meses | indiferente | indiferente | no encontrado |

- **Sustituido:** existe un informe o un resumen del mismo `hostname` con `completed_at` posterior.
- **Hold:** conservación interna excepcional del expediente afectado (dictamen LH1 6.b). Al vencer los 90 días el informe
  sale de la tabla de informes y se copia a un **expediente separado** (`ds_public_audit_report_hold_files`), sin
  permisos para `ds_api`, `ds_read` ni `ds_worker`. **No amplía lo que ve el público** ni prolonga el resumen: a los
  12 meses el resumen se borra con o sin hold. Levantado el hold, la purga siguiente borra el expediente.
- **Dominio excluido** (`opted_out_at`): no encontrado, como hasta ahora.
- El historial solo lista informes completos (≤ 90 días).
- El resumen solo existe para informes `public-audit-published-report-v2` (los V1 ya no se sirven).

## Resumen público

Contrato `public-audit-report-summary-v1` en `GET /api/desarrollo-seguro/v1/public-audit-v2/reports/:reportId/summary`,
con claves exactas: `contractVersion`, `reportId`, `hostname`, `status` (`complete`|`incomplete`), `completedAt`
(ISO UTC con milisegundos), `summaryCode` (código cerrado del informe; la web lo traduce a la explicación resumida),
`score` (entero 0-100 o `null`), `methodology` (`current`|`previous`), `scoreNote` (`null`|`provisional`|
`provisional_http`) y `reportSha256`.

- `score` es la cifra que mostraba el informe, con la precedencia de la web: nota única (`score.value`, si
  `rubricVersion` es `public-audit-rubric-v4` o `-v5`), `scoreV4.score`, `scoreV3.score` y, en informes anteriores, `score.value`
  solo con estado `scored` y observación esencial completa. `scoreNote = provisional` si el bloque que da la cifra la marca
  provisional. Con la nota provisional por HTTP sin cifrar (T1, nunca con nota única) es `null` y `scoreNote = provisional_http`.
- La tabla interna guarda además `rubric_version` (versión de reglas de la cifra); no sale en el contrato público.
- No contiene URL, rutas, hallazgos, evidencias, capturas, cookies, cabeceras, IP ni textos generados.
- Fuera de 90 días–12 meses, sustituido, excluido o inexistente: `404 public_audit_v2_report_not_found`.
- La web pide primero el informe; con 404 pide el resumen; con 404 del resumen muestra «No se encontró».
- La pantalla declara que la huella es solo una referencia de integridad y no permite reconstruir la evidencia eliminada.

## Huella: `ds-canonical-json-v1`

`reportSha256` = SHA-256 (hex en minúsculas) de los bytes UTF-8 de la serialización canónica del documento publicado
(`report_json`). No usa el texto `jsonb` de PostgreSQL.

1. Sin espacios ni saltos entre elementos.
2. Claves de objeto ordenadas por punto de código Unicode (orden de bytes UTF-8).
3. Los vectores conservan su orden.
4. Cadenas como `JSON.stringify`: escapes `\"`, `\\`, `\b`, `\t`, `\n`, `\f`, `\r`; el resto de U+0000–U+001F como
   `\u00xx` en minúsculas; todo lo demás literal.
5. Números en decimal sin exponente, sin ceros finales en la fracción y sin `-0`.
6. `true`, `false`, `null`.

Implementaciones: `ds_canonical_json_v1(jsonb)` (105) y `canonicalJsonV1` (persistence). Las dos se comprueban contra
el mismo vector de prueba:

- Documento: `{"b":[1.50,-0.0,1e21,0.05,true,false,null],"a":{"ñ":"línea\n\t\"\\\u0001","\uE000":1,"😀":2},"A":""}`
- Forma canónica: `{"A":"","a":{"ñ":"línea\n\t\"\\\u0001","<U+E000 literal>":1,"😀":2},"b":[1.5,0,1000000000000000000000,0.05,true,false,null]}`
- SHA-256: `d6d72874e1ad8b7bb76c09c1bf406e58e4db50fb36afcd80e6063937db6c0f28`

La tabla de rectificaciones de nodo/W4 (migración 109) usa **otro formato**: SHA-256 de `report_json::text` de
PostgreSQL. Sus huellas no coinciden con estas. El dictamen 35.4 obliga a W4 a guardar huellas; debe adoptar este
formato antes de desplegarse o documentar el suyo.

## Purgas (105)

- **90 días** (`ds_purge_expired_reports`, 110): guarda el resumen de todo informe vencido, copia al expediente separado
  los informes con hold activo, borra los informes vencidos de la tabla de informes, borra el registro interno sin hold
  activo 5 años después de dejar de estar expuesto (dictamen 53, punto 3: a los 12 meses; 90 días si está sustituido;
  la exclusión del dominio si es anterior) y borra expedientes cuyo hold ya no está activo.
- **12 meses:** el resumen sale de la API pública (`ds_read_public_audit_report_summary`) pero queda en la tabla interna
  hasta 5 años después (ver «Decisión del coordinador»). La «referencia mínima de archivo» de LH1 6.b (identificador,
  fecha, resultado, versión de reglas y huella) es esa tabla interna.
- **Inactividad 30 días** (`ds_purge_inactive_public_reports`): **ya no borra `ds_public_audit_reports`**. Antes
  eliminaba a los 30 días los informes de dominios `on_demand` sin certificación, incompatible con «completo hasta 90
  días y resumen hasta 12 meses» y con la política publicada. Sigue purgando fichas, runs y trabajos como antes.
- El trabajo conserva su fila con `report_id` nulo (103). El registro de evidencias sobrevive sin FK al informe.
- Diagnóstico por etapa (103): `retention_reports_purge_failed`, `retention_inactive_purge_failed`,
  `retention_failure_category_purge_failed`, `retention_visual_evidence_purge_failed`,
  `retention_stale_domain_purge_failed`.

## Despliegue y compatibilidad

`main` (RET1) desplegó antes la 106 y la 115; no se reescriben. Sobre esa base se aplican la 107 a la 110 (el migrador
salta lo registrado), y el resultado es el mismo que en una base nueva: la 115 no hace nada si la purga de inactividad ya
conserva los informes. La 107 no redefine `ds_purge_inactive_public_reports` (lo hace la 115), para no deshacer una
definición posterior ya aplicada. Al integrar `nodo/RET1-dominio` (116) se conservan su función
`ds_purge_orphan_public_scan_jobs` en el planificador y su permiso.

Orden: migración 107 → aprovisionamiento de permisos (`EXECUTE` del lector de resumen para `ds_api`) → API → web.
Sin bandera: el resumen es una ruta nueva y el informe completo no cambia de forma. Web antigua con API nueva: «No se
encontró» pasados 90 días, como hoy. Web nueva con API antigua: el resumen responde 404 y se ve igual. La ruta vive en
el controlador de lectura V2, así que sigue a `DS_PUBLIC_AUDIT_V2_READ_ENABLED`.

## Sin decidir

- **Sustitución antes de 90 días.** El literal del dictamen 35.1 dice «hasta que sean sustituidos por una versión
  posterior»; hoy el informe anterior sigue legible hasta sus 90 días y el historial lo lista. Retirarlo al instante
  vaciaría el historial. **Debe decidirse antes de publicar la política.**
- **Archivo interno tras 12 meses** (LH1 6.b): plazo provisional de 5 años fijado (ver «Decisión del coordinador»; duda
  RET-D1). Pendiente: acceso formal y si se declara en la política.
- **Registro de clasificación candidato/acreditado** (LH1 6.c, cinco años): el registro de 095 no tiene purga; ninguna
  fila puede alcanzar cinco años antes de 2031. Sus eventos son inmutables.
- **Renovación documentada** de sello o ficha.
- **Deber legal o reclamación sin filas en el registro de evidencias:** el único mecanismo de hold es el de 095.
- **Efecto en checks, métricas y runs** (hueco 2 de nodo/LH1) y **holds de LH1** (`ds_legal_holds`, no integrados).

## Criterios de aceptación (PostgreSQL 19 efímero y recorrido API/web)

1. A 89 días, tras ambas purgas, el enlace devuelve el informe completo y no hay resumen público.
2. A 91 días devuelve 404 como informe y 200 como resumen, antes y después de la purga.
3. A más de 12 meses, ambos 404, también con hold.
4. Con hold a 91 días: el informe pasa al expediente separado, sale de la tabla de informes y el público solo ve el
   resumen; levantado el hold, la purga borra el expediente. Ningún rol de ejecución puede leer el expediente.
5. Sustituido a más de 90 días: ambos 404.
6. La huella SQL y la de TypeScript coinciden con el vector.
7. El resumen no admite `UPDATE` y no tiene columna `report_json`; el expediente tampoco admite `UPDATE`.
8. 106 y 108 son repetibles.
9. La web muestra el resumen a 390 y 1440 px, claro y oscuro, sin desbordamiento, con un único `h1`.

## Decisión del coordinador (2026-12-24) — migración 107

- A los 90 días la purga elimina solo la evidencia: el informe completo (`ds_public_audit_reports`), sus métricas, checks y ejecuciones.
- El resumen (identificador, hostname, fecha, estado, código de resultado, puntuación si existe, versión de reglas/metodología y huella) se guarda en `ds_public_audit_report_summaries` ANTES de borrar la evidencia. Todo informe vencido genera resumen, también los `public-audit-published-report-v1` y los de código no estándar. Sin código, `summary_code` queda NULL; no se inventa valor.
- La huella es solo referencia de integridad: no permite reconstruir la evidencia eliminada.
- La API pública muestra el resumen solo entre 90 días y 12 meses y si no está sustituido por una versión posterior (`ds_read_public_audit_report_summary`).
- A los 12 meses el resumen sale de la API pública y se conserva solo internamente, con acceso restringido (dictamen 36, 6.b).
- **Plazo interno (PROVISIONAL, decisión confirmada):** el registro interno se conserva **5 años** después de la ventana
  pública de 12 meses, es decir, se borra a los **6 años** desde la publicación. La purga de 90 días (`ds_purge_expired_reports`)
  lo borra al cumplirse, salvo hold activo sobre el informe. El plazo es la constante única `public.ds_internal_summary_retention()`
  (migración 107): para cambiarlo basta con cambiar ese valor. La lectura lo interpreta como 12 meses + 5 años (no 5 años desde la publicación); duda RET-D1 en `textos-a-comprobar-por-el-abogado.md`.
- La purga de 30 días de inactividad solo afecta a evidencia (ejecuciones, métricas, checks y trabajos); no toca resúmenes.
- Reclamación, investigación o hold: el informe completo va a `ds_public_audit_report_hold_files` (expediente separado) mientras dure el hold.
- Purga de inactividad de 30 días (dominios `on_demand`): borra solo ejecuciones, métricas, checks y trabajos (evidencia). No borra informes ni resúmenes.
- Historial de rectificaciones: no lo gestiona esta migración. W4 (migración 109) crea `ds_public_audit_report_rectifications`, sin clave externa a informes; la purga de 90 días no la toca. Integrado en la migración 109.
- Número 112 reservado para R1: no usado.

## Custodia, métricas técnicas e informe sustituido (migración 114, dictamen 53: puntos 1, 2 y 21)

- **Métricas técnicas** (`ds_scan_metrics`): se borran a los 30 días de terminado el análisis, en todos los perfiles; el
  análisis y el informe siguen. Corte posterior a 30 días: `technical_metrics_retention_window_not_reached`.
- **Historial de rectificaciones:** cinco años desde cada anotación, nunca mientras exista el informe, su resumen o su
  expediente, ni con una conservación abierta o cerrada hace menos de cinco años.
- **Registro de una conservación cerrada:** cinco años desde el cierre, si ya no hay informe ni resumen. Los eventos de
  custodia son inmutables y no llevan datos personales: se conservan.
- **Revisión periódica:** `retention-scheduler` avisa con `retention_custody_review_due` mientras una conservación abierta
  lleve más de un año sin revisión anotada. Quien la revisa la anota con `ds_record_public_audit_hold_review_v1` o la cierra.
- **Informe sustituido:** si hay otro informe o resumen posterior del mismo dominio, la API añade `historic: true` y la web
  muestra «Informe histórico». Si no puede saberse, el informe no se sirve. API y web se despliegan juntas: una web
  anterior rechaza el campo.
