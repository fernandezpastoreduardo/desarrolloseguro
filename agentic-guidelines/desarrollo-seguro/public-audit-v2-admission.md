# Admisión de análisis V2 y estado del trabajo (entrega V2-1)

> **Estado actual:** la admisión está implementada y activada en producción desde el 2026-12-17. El consumidor V2-2 y el
> procesador de red V2-3 están registrados en el worker y activados desde esa fecha; un análisis avanza mientras
> `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true`. Las frases de este documento sobre «sin worker» describen
> el corte V2-1 y no el estado de producción actual.

## Objetivo

Permitir que cualquier persona pida desde `/app/v2/` el análisis de un dominio y
vea el estado de su trabajo en una lista. Es la primera de una serie de
entregas pequeñas del motor V2; esta solo encola y consulta estado. No ejecuta
mediciones ni publica informes: eso llega con el worker V2 (entrega V2-2).

## Límites

- Todo el cambio vive en `/app/v2/` y bajo `/api/desarrollo-seguro/v1/public-audit-v2/`.
  No se modifican `/app/`, las rutas API legacy, `ScanJobProcessor`, ni nada de la
  auditoría privada (`internal-audit-*`, `processor-auditor-*`).
- Se reutiliza la SQL existente (`ds_enqueue_public_audit`,
  `ds_read_public_audit_job`, migración 086). No se añaden migraciones salvo que
  una prueba demuestre que hace falta.
- Sin dependencias nuevas. Estilos solo en SCSS.
- Puede pedir análisis cualquier persona sobre cualquier dominio. La pantalla exige
  marcar la casilla de autorización antes de pedirlo (dictamen 37, punto 5; ver «Web»).
  Sin cuentas ni cookies.
- La bandera de admisión es independiente de la de lectura y está **activada en
  producción desde el 2026-12-17** (`DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED=true` por defecto en Compose). Sin worker activo, un trabajo encolado no avanza; por eso ambas banderas se activan juntas.

- **V1:** `/app/` exige su propia casilla antes de pedir un análisis y consultar una dirección no lo dispara
  (dictamen 38, puntos 5 y 8; ver [`amt-v1-portal-v1-dictamen-38.md`](amt-v1-portal-v1-dictamen-38.md)). Su literal es el
  del punto 5 del dictamen 38, sin la coletilla de `/app/v2/`; el aviso sin marcar es el mismo en las dos.

## API

Bandera `DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED` (en Compose de producción vale `true` por defecto desde el 2026-12-17; para apagarla, fijar `false` y redesplegar): ausente o `false` apaga; `true`
enciende; cualquier otro valor aborta el arranque con
`public_audit_v2_admission_flag_invalid`. Con la bandera apagada las dos rutas
siguientes responden 404. Se registran en un controlador propio; el controlador
de lectura V2 sigue sin exponer ningún `POST`.

1. `POST /public-audit-v2/domains/:hostname/analysis-requests`
   - Cuerpo exacto: `{ "authorized": true, "targetUrl": string }`. Cualquier otra
     forma → 400 `analysis_authorization_required`. La API exige
     `authorized: true`; el cliente web solo envía la petición con la casilla de autorización marcada.
   - `targetUrl` debe ser exactamente `https://<hostname>/` (solo raíz, sin
     query ni fragmento, mismo hostname que la ruta): el usuario introduce un
     dominio. Una ruta distinta se rechaza como `invalid_public_audit_v2_request`.
   - Respuesta 202, `Cache-Control: no-store`:
     `{ hostname, targetUrl, state: "queued" | "running", jobId }`.
   - `capacity_reached` → 503 `public_audit_v2_capacity_reached`. Dominio dado de
     baja → 409 `public_audit_domain_unavailable`. Entrada rechazada por SQL →
     400 `invalid_public_audit_admission`. Fallo de almacenamiento → 503
     `development_security_unavailable`, registrando solo un código seguro.
   - Si ya hay un trabajo activo para el hostname, devuelve ese mismo `jobId`.
   - Límite de un análisis por dominio cada 10 minutos, para todos los análisis (FLW2-T6, migración 101). Si no hay
     trabajo activo y el dominio tiene un informe publicado hace menos de 10 min (trabajo `complete` con
     `reportId`, medido desde `finished_at`), devuelve ese trabajo (`complete`) y su `jobId`,
     sin encolar. No es un error para el usuario: la web abre el informe que ya existe. Orden: activo → informe reciente
     → capacidad. Un trabajo `failed` o `incomplete` **no bloquea** (un incompleto es un defecto del motor y no debe impedir reintentar): el reintento se encola al momento
     (espera 0 s). Un informe de 10 minutos o más tampoco bloquea. Orden de despliegue: web (acepta `complete`/
     `incomplete` en la respuesta del POST) → migración 101 → API; con la API antigua nunca llega el estado nuevo.
2. `GET /public-audit-v2/domains/:hostname/jobs/:jobId`
   - Respuesta, `Cache-Control: no-store`:
     `{ jobId, hostname, state: "queued"|"running"|"complete"|"incomplete"|"failed",
     queuedAt, startedAt|null, finishedAt|null, progress: {stage, code}|null,
     errorCode|null, reportId|null }` (`progress` solo en `running`). Además, `failureCategory` (solo en `failed`) y
     `failureStage` (solo en `failed` con fase conocida; en el resto la clave no aparece): fase en la que se detuvo el
     trabajo, según [pasos del progreso](public-audit-v2-progress-steps.md) §3 y §5.
   - Se valida cada fila: forma, estados y que `progress.stage`/`code` estén en
     las listas permitidas. Una fila inválida → 503, nunca datos crudos.
   - Trabajo inexistente o de otro hostname → 404.
3. Ambas rutas usan `PublicScanRateLimitGuard`. Su 429 lleva `Retry-After` en segundos; la web lo lee y, al pedir o
   reintentar un análisis, dice «Has hecho demasiadas solicitudes. Espera N segundos y vuelve a intentarlo.». Solo
   acepta un entero de 1 a 3600; sin él, no inventa una cifra y dice «Espera un momento.». El sondeo del progreso no
   muestra la cifra.

## Persistencia

- `ds_api` recibe `EXECUTE` solo sobre `ds_enqueue_public_audit(text,text)` y
  `ds_read_public_audit_job(text,uuid)`, en `provision-database.ts` y
  `production-provision-database.ts`.
- `ds_api` sigue sin poder reclamar, renovar, actualizar progreso, finalizar,
  fallar, recuperar ni publicar. La prueba de aprovisionamiento que hoy exige
  «la API no puede admitir» se sustituye por «puede admitir y leer estado» y por
  «no puede reclamar ni publicar».
- Acoplamiento con V1: la función registra el hostname en `ds_domains` como
  `on_demand` y comparte con V1 el tope de 1000 dominios. La versión de la
  migración 086 lo registraba con el perfil `public-audit-v1`, que el lector de
  `/app/` no reconoce y hacía fallar su consulta de estado
  (`invalid_public_report_row`). La migración 094 sustituye la función para
  registrar con `domain-v5` (como la admisión de V1). No modifica filas existentes: no toca datos que use `/app/`.
  Una prueba de integración confirma que el estado V1 de un hostname registrado
  por V2 es el de un dominio sin informes.
- Fase del fallo (FLW2-T4, migración 104): un trabajo `failed` conserva la fase de su último progreso válido en
  `failure_stage`, fijada por trigger al pasar a `failed`; sin progreso válido, `null`. Relleno de los fallidos anteriores.
- Las transiciones de la cola del Worker (reclamar, progreso, fallo) se ejercitan en la
  prueba de integración con el rol real `ds_worker`.

## Web (`/app/v2/`)

- Sección «Solicitar análisis»: campo de dominio y botón «Auditar», sin placeholder de ejemplo ni pista bajo el campo.
  Junto al botón, y como su descripción accesible, una frase llana y sin contenido legal dice qué se va a hacer
  (decisión del desarrollador, 2026-12-24); es informativa y no sustituye a la casilla.
  **Confirmación obligatoria** (dictamen 37, punto 5; decidido por el abogado, sustituye a la decisión previa «sin
  casilla»): casilla sin marcar por defecto, con el literal «Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis y acepto que DesarrolloSeguro realice una observación automatizada del dominio indicado.».
  Sin marcarla no se envía nada: aparece junto a ella, literal (dictamen 38, punto 8): «Debes confirmar que eres titular del sitio o que tienes
  autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.», la casilla queda `aria-invalid`, descrita por el mensaje, y recibe el foco (si además el
  dominio no vale, se muestran los dos errores y el foco va al campo). «Reintentar», en un trabajo fallido, muestra la
  misma casilla y la exige: pide un análisis nuevo. «Solicitar de nuevo», «Solicitar análisis» y el historial solo
  enlazan a la entrada. La casilla no se guarda en el navegador y se desmarca tras una solicitud admitida.
  La API sigue exigiendo `authorized: true`.
  La entrada no ofrece «Consultar informes anteriores» ni otra opción (decisión del desarrollador, 2026-12-24); la
  vista de historial se conserva.
  La entrada se comprueba antes de llamar a la API y el error, en lenguaje llano y según la causa (vacío, usuario o «@»,
  espacios, dirección IP, sin terminación, otro), aparece justo debajo del campo. «%» y nombres reservados conservan
  sus textos aprobados. Enter en el campo y el botón
  envían la misma petición.
  Validación local del dominio antes de llamar a la API.
  El campo admite pegar una dirección web, que se reduce a su dominio (ver
  [política de hostname](public-audit-v2-hostname-policy.md), «Dirección pegada»).
- Al admitirse, la web navega a la vista de progreso `/app/v2/?audit-job=<id>&audit-host=<dominio>` (UI-9a). No hay lista
  de sesión ni almacenamiento en el navegador: el estado vive en la URL.
- La vista valida el identificador (UUID) y el dominio antes de llamar a la API; si no son válidos, muestra el error y un
  enlace a «Solicitar análisis». Consulta al montar (una recarga reanuda) y luego con espera creciente durante 10 minutos
  ([sondeo con espera creciente](public-audit-v2-progress-polling-backoff.md)); al
  agotarse, el botón «Seguir comprobando» reanuda el seguimiento.
- Presenta los cuatro pasos reales ([pasos del progreso](public-audit-v2-progress-steps.md)): los anteriores al actual
  «Superado», los siguientes «Pendiente». Un trabajo terminado no publica etapa: todos «Superado». Un trabajo
  fallido marca el paso de su `failureStage` como «No se completó» (FLW2-T4); sin fase, todos «Sin información», salvo que
  la pantalla hubiera recibido ya el fallo de una fase (ver [pasos del progreso](public-audit-v2-progress-steps.md) §3).
- Estado `complete`/`incomplete` con `reportId`: botón «Abrir el informe» (la apertura automática es UI-9b).
- `failed`: muestra el motivo llano (`PROGRESS_FAILURE_REASONS`), la casilla de autorización con «Reintentar» y
  enlaces a solicitar de nuevo o al historial.
- Respuesta 404 en el POST: «El análisis V2 todavía no está disponible».
  503 por capacidad: mensaje propio. Nada de contenido crudo de la respuesta.
- Conserva navegación y pie comunes. No cambia la consulta de historial.

## Criterios de aceptación

1. Bandera apagada: ambas rutas 404 y la salud del API no cambia. Bandera
   inválida: el arranque falla con el código indicado.
2. POST válido devuelve 202 con `jobId`; repetirlo mientras el trabajo está
   activo devuelve el mismo `jobId`. Cuerpos inválidos, hostname distinto,
   query/fragmento e IP literal se rechazan sin tocar la base.
3. GET devuelve el estado de cada fase del trabajo y 404 para ids ajenos.
4. Contrato de que el controlador de lectura sigue sin `POST`.
5. Integración PostgreSQL: encolar, leer estado `queued`, simular `running` con
   progreso permitido, fallo y terminal; `ds_api` no puede reclamar ni publicar.
6. Regresión V1 sobre un hostname registrado por V2 (estado e historial).
7. Web: validación, envío, fila `queued`→`running`→`complete` con enlace,
   `failed`, 404, capacidad, fin del sondeo y reanudación; teclado y foco.
8. Recorrido integrado local con API, PostgreSQL y web reales: formulario →
   trabajo `queued` visible, sin llamadas a rutas legacy.
9. Typecheck, lint, build, Vitest de módulos afectados, integración PostgreSQL,
   Playwright de `/app/v2/`, Lighthouse ≥ 96 en escritorio y móvil sobre `/app/` y
   `/app/v2/` (el laboratorio pasa a medir ambas rutas), y Sonar local.
10. `/app/` y su Lighthouse/Playwright existentes siguen pasando sin cambios.

## Fuera de alcance

Worker, ejecución de mediciones, publicación de informes, activación en
producción, formulario en `/app/`, límites nuevos distintos a los de la SQL.
