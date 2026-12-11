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
  `public-audit-report-v1`, lector/escritor y purga; conservar íntegros los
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
  en estado terminal, `reportId` y `complete | incomplete | failed`.
- `GET /reports/:reportId` responde exclusivamente el parser
  `PublicAuditReportV1` (`public-audit-report-v1`), ligado al hostname
  solicitado. `Cache-Control: no-store`.
- `GET /domains/:hostname/history` devuelve hasta 12 informes
  `public-audit-v1` de ese dominio, descendentes por `completedAt`, con enlace
  a los UUID; no mezcla perfiles legacy. `Cache-Control: no-store`.

El DTO se deriva de `PublicAuditReportV1` en Core y conserva versión del perfil,
ejecución y rúbrica que ya están representadas en sus contratos. Si el contrato
de lectura requiere un campo nuevo, se especifica y versiona antes de
implementarlo. Nunca incluye tráfico bruto, cuerpos, valores de cookies,
cabeceras, credenciales, IP como identidad, rutas/query de redirección ni texto
arbitrario de error. Una evidencia pública solo se muestra si está aprobada
por su proyección pública saneada.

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
