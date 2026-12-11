# Cola aislada de auditoría pública v1

## Alcance

Define el contrato PostgreSQL del corte T12-C1: admisión persistida, estado,
lease y ACL para solicitudes HTTP públicas nuevas. La tabla y funciones son
aditivas. No modifican las funciones, tabla, roles efectivos ni semántica de
`ds_scan_jobs`, y no activan aún el encolado de producción. T12-D conectará la
admisión HTTP; T12-C2 añadirá el worker público.

## Registro de trabajo

`public.ds_public_audit_jobs` contiene solo:

- `id uuid`: UUID de análisis generado por PostgreSQL.
- `hostname text`: hostname DNS canónico validado y admitido como dominio
  público `on_demand`.
- `profile_version`: constante `public-audit-v1`.
- `target_url text`: URL HTTP(S) normalizada y validada; no se guardan query ni
  fragmento.
- `state`: `queued`, `running`, `complete`, `incomplete` o `failed`.
- `queued_at`, `available_at`, `lease_until`, `lease_token`, `attempts`,
  `started_at`, `finished_at`: admisión y fencing de ejecución.
- `progress_json`: objeto JSON con `stage`/`code` allowlisted; no contiene
  URL, IP, texto arbitrario, secretos ni evidencia.
- `public_error_code`, `run_id`, `report_id`: causa cerrada y referencias
  terminales; reportId solo en terminal válido persistido.

Solo puede existir un trabajo activo por hostname. Reintento conserva el UUID
de análisis, incrementa intentos y emite un lease token nuevo. `started_at`
conserva la hora del primer claim y sigue presente si un lease vencido devuelve
el trabajo a `queued`; `finished_at` vuelve a NULL mientras espera el siguiente
claim. La lease se limita a 30 segundos–10 minutos y los reintentos a 3.
`complete`, `incomplete` y `failed` son terminales e inmutables.

## Operaciones PostgreSQL

- `ds_enqueue_public_audit(text, text)` admite hostname canónico y URL
  normalizada. Si el host no existe, registra solo una fila `on_demand` con
  perfil `public-audit-v1`, sujeta al límite de 1000 hosts `on_demand`; si ya
  existe y no está excluido, permite encolar sin modificar su inscripción,
  perfil ni historial. Si está excluido, rechaza. Responde
  `{outcome: queued|running|capacity_reached, job_id}`; el
  duplicado activo devuelve su mismo id. La cota global es 10 trabajos
  `queued`, igual a la capacidad vigente. La ruta debe validar body cerrado,
  coincidencia URL/hostname y destino antes de llamar esta función. La cola
  rechaza query y fragmento; la API no los recorta ni los conserva hasta que
  producto cierre esa decisión.
- `ds_claim_next_public_audit(integer)` reclama atómicamente el más antiguo
  elegible con `FOR UPDATE SKIP LOCKED`, establece lease/token/start y devuelve
  únicamente id, hostname, perfil, URL admitida y token. Solo
  `ds_public_worker` puede ejecutarla.
- `ds_renew_public_audit_lease(uuid, uuid, integer)` renueva solo el lease
  vigente y devuelve boolean.
- `ds_update_public_audit_progress(uuid, uuid, jsonb)` acepta solo etapas y
  códigos declarados, bajo lease vigente.
- `ds_recover_expired_public_audits(integer)` devuelve vencidos a la cola hasta
  3 intentos; luego los marca `failed` con código `lease_expired`.
- La operación interna genérica `ds_finish_public_audit(uuid, uuid, text,
  text, uuid, uuid)` conserva el terminal fail-closed y queda sin EXECUTE para
  cualquier rol runtime. El publisher atómico es su único llamador para
  complete/incomplete. La interfaz runtime `ds_fail_public_audit(uuid, uuid,
  text)` solo admite lease y causa allowlisted y fija internamente
  `failed`/`NULL`/`NULL`; no puede asociar informe ni runId. El detalle está en
  [`public-audit-c4-atomic-publish-v1.md`](public-audit-c4-atomic-publish-v1.md).
- `ds_read_public_audit_job(text, uuid)` filtra por hostname e id y devuelve
estado/progreso seguro con `stage`/`code` allowlisted, además de `started_at`
  y `finished_at`; solo `ds_api` puede ejecutarla. `started_at` es nulo antes
  del primer claim y queda fijado al primer claim incluso durante un retry en
  `queued`. La API y `ds_read` carecen de SELECT
  directo sobre la tabla.

Todas las funciones son `SECURITY DEFINER`, tienen `search_path` fijo, revocan
`PUBLIC`, reciben argumentos cerrados y no exponen SQL genérico. El escritor
`ds_api` puede ejecutar solo admisión; `ds_public_worker` puede ejecutar solo
claim/renew/progress/recovery, el fallo restringido `ds_fail_public_audit` y
publicar informes mediante la operación atómica C4. No puede usar la función
genérica de finalización ni el writer independiente de informes.
`ds_worker` tampoco puede ejecutar writers públicos y conserva solo sus
permisos legacy. `ds_api` puede leer estado por la función filtrada; `ds_read`
no obtiene acceso a la cola. Ninguno de estos roles tiene permisos directos de
DML en la cola nueva. El rol público no es miembro de `ds_read` ni `ds_worker`.

La tabla no referencia ni inserta en `ds_scan_jobs`, `ds_scan_runs` ni
certificaciones. Los roles del worker legacy no pueden reclamar trabajos
públicos porque `ds_claim_next_scan` conserva su tabla legacy y no reciben
permisos sobre la tabla o funciones públicas nuevas.

## Criterios de aceptación

1. Migraciones 086 y 088 aditivas; la 088 sustituye solo
   `ds_finish_public_audit` para verificar que `report_json.runId` coincide con
   `p_run_id`. La migración 085 y migraciones legacy no se editan.
2. PostgreSQL real prueba admisión válida, duplicado activo, capacidad, baja,
   estados, leases vencidos, `started_at` conservado al reencolar, rechazo de
   `run_id/report_id` cruzados y fencing por token antiguo.
3. Roles API, worker legacy, read y public worker prueban su matriz de
   privilegios. Ninguno salvo `ds_public_worker` ejecuta funciones de claim;
   `ds_worker` no reclama trabajos públicos. Ningún rol de runtime tiene DML
   directo ni acceso al JSON de progreso no saneado.
4. PostgreSQL compara las definiciones `ds_claim_next_scan` antes/después y
   demuestra que un trabajo público nunca aparece en la cola legacy.
5. Suite de persistencia, typecheck, lint y `git diff --check` pasan.

## Fuera de alcance

No se conecta todavía una ruta API ni proceso worker, no se cambian credenciales
de despliegue, no se publica ningún perfil y no se cambia el scheduler o la
certificación. C2 debe resolver la identidad de conexión del worker dedicado
antes de conectarle un runtime.
