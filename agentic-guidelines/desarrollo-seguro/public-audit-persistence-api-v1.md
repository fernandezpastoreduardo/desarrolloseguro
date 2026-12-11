# Persistencia y API del informe público v1

## Alcance de T12

Conectar el motor nuevo con solicitudes públicas, estado, informe e historial
mediante un perfil y DTO propios. El perfil se aplica a solicitudes públicas
iniciadas por usuarios para cualquier dominio admitido. Los escaneos
programados de certificación conservan su perfil, cola y reglas vigentes. La
auditoría privada de Grumphya conserva contratos, rutas, autenticación, datos,
dependencias y comportamiento.

T12 se entrega en incrementos revisables, y no se cambia el consumidor legacy
hasta que el flujo nuevo tenga integración completa:

- **T12-A — Contrato de lectura/escritura:** fijar parser estricto, DTO de
  persistencia, rutas dedicadas, estados y consultas de historial. No cambiar
  la cola productiva todavía.
- **T12-B — Persistencia aditiva:** crear almacenamiento separado para
  `public-audit-published-report-v1`, lector/escritor y purga; conservar íntegros los
  registros históricos legacy, certificaciones y sellos.
- **T12-C — Ejecución y admisión:** admitir solicitudes públicas al perfil
  `public-audit-v1`, conectar el worker a captura, controles deterministas,
  fuentes y Luna, y finalizar en la persistencia nueva.
- **T12-D — API y portal:** servir estado, informe e historial desde rutas
  dedicadas y renderizar el DTO nuevo; no reinterpretar informes legacy como
  `public-audit-v1`.
- **T12-E — Recorrido integrado:** verificar admisión, ejecución, persistencia,
  consulta y render del informe en PostgreSQL y LAB antes de publicar o hacer el
  corte de tráfico.

Cada incremento especifica aceptación adicional antes de tocar su código.

## Rutas y respuestas objetivo

Prefijo: `/api/desarrollo-seguro/v1/public-audit`.

- `POST /domains/:hostname/analysis-requests` acepta solo `{ authorized:
  true, targetUrl }`; el servidor valida que la URL normalizada corresponda al
  hostname del path y no acepta selección de perfil ni parámetros de captura.
  Responde `202`, `Cache-Control: no-store` y `{ hostname, jobId, state:
  "queued" | "running" }`.
- `GET /domains/:hostname/analyses/:jobId` responde estado/progreso seguro y,
  en estado terminal, `reportId` solo para `complete` e `incomplete`; `failed`
  responde `reportId: null`. La causa de fallo conserva el contrato allowlisted
  de ejecución.
- `GET /reports/:reportId` responde exclusivamente el parser
  `PublicAuditPublishedReportV1` (`public-audit-published-report-v1`), ligado
  al hostname solicitado. Solo hay informes `complete` o `incomplete`; los
  trabajos `failed` no crean informe ni entrada de historial.
  `Cache-Control: no-store`.
- `GET /domains/:hostname/history` devuelve hasta 12 informes
  `public-audit-v1` de ese dominio, descendentes por `completedAt`, con enlace
  a los UUID; no mezcla perfiles legacy. `Cache-Control: no-store`.

El DTO persistido y servido es `PublicAuditPublishedReportV1` de Core. Mantiene
`reportId` y `runId` como identificadores explícitos, hostname pedido/final,
perfil, versiones de reglas/rúbrica, etapas, observaciones, hallazgos, fuentes,
evidencia pública, cobertura y causas. Nunca incluye tráfico bruto, cuerpos,
valores de cookies, cabeceras, credenciales, IP como identidad, rutas/query de
redirección ni texto arbitrario de error. Una evidencia pública solo se muestra
si está aprobada por su proyección pública saneada.

## Persistencia y retención

- Usar almacenamiento dedicado al informe nuevo; no introducir JSON del informe
  en columnas legacy ni alterar filas ya existentes.
- Los informes legacy se siguen leyendo con sus parsers actuales, sin
  migración ni reescritura. Certificación y sello siguen consultando solo los
  perfiles existentes.
- Reutilizar la política pública vigente: el historial presenta como máximo
  12 resultados por dominio; la política de inactividad purga informes
  `on_demand` sin certificación activa tras 30 días; la purga general conserva
  el límite máximo actual de 90 días. La tabla nueva entra en ambas rutas de
  purga bajo el rol de retención y sus permisos mínimos.
- La captura bruta solo vive en memoria, hasta 16 MiB por análisis, y se
  descarta al finalizar. No se crean objetos de custodia ni se conserva tráfico
  bruto en DB, archivos, logs, informes públicos o Luna.

## Barrera privada y reglas de puntuación

- Un trabajo `public-audit-v1` nunca llama al cliente de auditoría privada ni
  recibe resúmenes, diagnósticos, JWT o scopes privados. Solo la ruta privada
  vigente puede obtener esas capacidades.
- La tabla y API nuevas no escriben ni sirven los campos privados de informes
  legacy. Migraciones aditivas y las suites privadas existentes pasan sin
  cambios de comportamiento.
- `PublicAuditReportV1` usa la rúbrica versionada nueva; la nota ética no se
  proyecta a `betaCertification`, certificado ni sello.
- No se sustituye el perfil público existente en producción hasta validar el
  recorrido nuevo de extremo a extremo. Después, el corte se hace para todas
  las solicitudes públicas de usuario, manteniendo el scheduler de
  certificación legacy.

## Aceptación de T12-A

1. Pruebas TDD validan el DTO persistible y rechazan campos desconocidos,
   contrato/perfil incorrecto, UUID/fechas inválidas, hostname no canónico,
   cadenas de redirección inconexas, refs huérfanas y propiedades de evidencia
   sensible.
2. Pruebas de contrato fijan las cuatro rutas, estados, respuestas sin caché,
   host del path y cuerpo de admisión cerrado; las rutas legacy mantienen sus
   schemas actuales.
3. La consulta de historial devuelve a lo sumo 12 del hostname exacto y del
   perfil nuevo, ordenados por fecha; no añade certificados ni informes
   legacy.
4. El módulo queda definido sin instalar dependencias y sin escribir filas ni
   cambiar la cola en producción.
5. Tras implementar, se documenta el contrato terminado en `doc/` y se ejecutan
   pruebas de módulo, API, integración y barrera privada según lo que toque el
   incremento.

## T12-B — Persistencia aislada del informe publicado

### Esquema

- Añadir una migración consecutiva en `apps/desarrollo-seguro/persistence/migrations/`
  y registrarla en `run-migrations.ts` sin reescribir migraciones ya aplicadas.
- Crear `ds_public_audit_reports` como tabla aparte de `ds_scan_runs` y sus
  tablas auxiliares. Columnas indexables: UUID `id` enlazado a `reportId`,
  `hostname`, `profile_version` fijo `public-audit-v1`, estado terminal,
  `completed_at`, score entero nullable y `report_json` JSONB. `report_json`
  conserva el `PublicAuditPublishedReportV1` validado completo y de forma
  opaca al store; no se extraen ni reinterpretan sus estructuras anidadas.
  Las columnas de identidad, estado, score y fecha deben coincidir con el JSON.
  T12-B no añade referencias ni modificaciones a `ds_scan_jobs` ni cambia sus
  funciones de admisión, claim, progreso o finalización; C1 definirá su propia
  cola para el motor nuevo.
- La tabla referencia `ds_domains(hostname)` sin `ON DELETE CASCADE`. Índices
  para historial `(hostname, completed_at DESC)` y purga por `completed_at`.
  Los informes son inmutables: reutilizar `ds_reject_report_mutation` para
  UPDATE/DELETE ordinarios; las purgas se ejecutan como propietario mediante
  funciones `SECURITY DEFINER`.
- La aplicación llama a `parsePublicAuditPublishedReportV1` antes de escribir y
  tras leer. El SQL valida versión, identidad, host, estado, fecha y score; no
  sustituye al parser completo ni modifica
  campos del DTO.

### Interfaces y ACL

- `ds_store_public_audit_report(jsonb) RETURNS uuid`: función `SECURITY
  DEFINER`, idempotente para contenido idéntico y error seguro si existe el
  UUID con distinto contenido. Requiere un dominio existente no excluido,
  cualquiera que sea su `enrollment`; no cambia ni el alta ni la clasificación
  de dominios existentes. Es un helper interno de la publicación atómica; los
  roles runtime no reciben EXECUTE directo. Ningún informe `failed` se guarda.
- La función de publicación atómica C4 es la única operación runtime que puede
  crear informes y solo `ds_public_worker` puede ejecutarla. Almacena el
  informe y finaliza el trabajo exitoso bajo el mismo lease y en una sola
  transacción. La interfaz separada para fallo no escribe informes y no admite
  estado, runId ni reportId variables. Para el diseño exacto, idempotencia,
  rollback, fallos y ACL véase
  [`public-audit-c4-atomic-publish-v1.md`](public-audit-c4-atomic-publish-v1.md).
- `ds_read_public_audit_report(uuid) RETURNS TABLE(...)`: devuelve solo la
  fila cuyo dominio no esté excluido. Solo `ds_api` puede ejecutarla.
- `ds_read_public_audit_history(text, integer) RETURNS SETOF ...`: admite
  hostname canónico, límite de 1 a 12, filtra hostname exacto y el perfil
  `public-audit-v1`, omite dominios excluidos y ordena `completed_at DESC`.
  Solo `ds_api` puede ejecutarla.
- Revocar EXECUTE a PUBLIC en todas las funciones nuevas; usar nombres de
  esquema explícitos y `search_path` seguro. `ds_retention` mantiene únicamente
  EXECUTE a las dos purgas; no recibe acceso de lectura o escritura directo.
  `ds_migrator` conserva la propiedad de tabla y funciones.
- El API hereda el rol `ds_read` actualmente, pero T12-B usa funciones de
  lectura dedicadas: no conceder SELECT de `report_json` al rol compartido.

### Retención

- Extender `ds_purge_inactive_public_reports(cutoff)` con un DELETE dirigido
  solo a `ds_public_audit_reports`: `on_demand`, fecha anterior al cutoff y sin
  certificación activa ni referencia certificada. Mantener el rechazo de
  cutoffs menores de 30 días. No alterar los candidatos ni borrar jobs,
  informes o checks legacy por esta nueva rama.
- Extender `ds_purge_expired_reports(cutoff)` con un DELETE separado de la
  tabla nueva para `completed_at < cutoff`; conservar la guarda de 90 días y
  todo el comportamiento legacy.
- Las solicitudes públicas pueden crear solo el registro de un hostname nuevo
  como `on_demand`, con el límite vigente de 1000 dominios públicos. Si el
  hostname ya existe y no está excluido, la cola dedicada puede admitirlo sin
  cambiar `enrollment`, `profile_version`, certificación ni filas legacy. Un
  hostname excluido no se admite. La purga por inactividad de 30 días se aplica
  a los informes de dominios `on_demand`; los demás informes públicos siguen
  sujetos a la purga general de 90 días.
- Las filas eliminadas por ambas funciones se incluyen una sola vez en el
  total devuelto. No crear un scheduler o política adicional.

### Aceptación previa para T12-B

1. TDD: el store valida informe antes de enviar SQL, rechaza evidencia sensible,
   y comprueba al leer que UUID, host, perfil, status y fecha de columnas
   coinciden con `PublicAuditPublishedReportV1`.
2. Pruebas PostgreSQL reales cubren inserción, lectura, historial limitado y
   ordenado, UUID duplicado idéntico idempotente, conflicto de contenido,
   informe opted-out no visible, inmutabilidad y rechazo de argumentos/JSON
   inconsistente.
3. Las pruebas ACL verifican: solo `ds_public_worker` ejecuta publicación
   atómica; `ds_worker` no ejecuta el writer público y mantiene sus permisos
   privados; `ds_api` ejecuta readers pero no writer/DML; `ds_retention`
   ejecuta purgas pero no lee ni escribe; PUBLIC no ejecuta funciones nuevas.
4. Pruebas de retención con cortes 30/90 verifican que vencen solo filas nuevas
   elegibles, que las filas dentro de ventana permanecen y que los registros
   legacy, certificaciones y sellos no cambian. Ejecutar mediante base de datos
   opt-in aislada y bootstrap de producción para comprobar los cinco roles.
5. Ejecutar suites de persistencia, parser publicado, typecheck/lint y recorrido
   PostgreSQL aplicable; documentar comportamiento y límites en `doc/` al
   completar el incremento.

## T12-B2 — Publicar para dominios ya registrados

El alcance aprobado cubre toda solicitud pública iniciada por usuario. El
escritor de informes debe aceptar un hostname existente con cualquier
`enrollment` siempre que no esté excluido. Esta ampliación se entrega en una
migración aditiva posterior; no se edita ni se vuelve a ejecutar la migración
085.

La implementación del store se publica mediante la subruta
`@desarrolloseguro/persistence/public-audit-reports`, para que API y Worker la
importen sin depender de rutas internas del paquete ni del store legacy de
`scan-store`.

### Aceptación previa para T12-B2

1. Añadir una migración consecutiva que reemplace únicamente
   `ds_store_public_audit_report(jsonb)` para exigir que el hostname exista y
   tenga `opted_out_at IS NULL`, sin filtrar por `enrollment`.
2. No cambiar `enrollment`, `profile_version`, filas legacy, certificaciones,
   sellos, ni la política de purga: 30 días por inactividad solo para
   `on_demand`; purga general al superar 90 días para los informes nuevos.
3. Pruebas PostgreSQL demuestran escritura/lectura de informe para un dominio
   `on_demand` y otro `monitored`, rechazo de dominio inexistente y excluido,
   y ausencia de cambios en sus metadatos/filas legacy.
4. Exportar el store mediante la subruta dedicada del paquete y comprobar su
   import desde consumidores workspace sin ampliar exports legacy.
5. Ejecutar suites de persistencia y PostgreSQL, ACL, typecheck/lint y
   `git diff --check`; documentar el resultado terminado en `doc/`.
