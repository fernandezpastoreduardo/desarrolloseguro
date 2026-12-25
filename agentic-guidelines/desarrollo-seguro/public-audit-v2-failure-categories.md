# Categorías de fallo del análisis V2 (T7a)

> **Retirada (decisión del usuario, 24/12/2026: no hay historial).** La web V2 no tiene vista de historial ni enlaces a ella: las direcciones antiguas (`?audit-host=`, `?view=history`) abren «Solicitar análisis» con el dominio ya escrito, sin enviarlo; el informe ofrece «Analizar otra web» y «Volver a analizar esta». La API de historial se conserva sin uso visible. Sustituye a lo que este documento diga sobre la vista.

Estado: backend, contrato y pantalla de error (T7b, sección 9).
Fuente jurídica: dictamen 26-27-28 (2026-12-24), secciones 26.2, 27 y 28.1. Decidido por el abogado; sustituye a decisiones previas.

## 1. Alcance

- Aplica a los trabajos de análisis público V2 que terminan en `state = 'failed'`.
- Un trabajo `incomplete` o `complete` no lleva categoría de fallo. Sus observaciones incompletas siguen publicando su
  causa de captura cerrada en el informe, como hasta ahora (no es un trabajo fallido).
- No amplía los siete `errorCode` existentes (`capture_failed`, `consent_incomplete`, `deterministic_check_failed`,
  `luna_unavailable`, `report_validation_failed`, `persistence_failed`, `lease_expired`). La categoría se guarda en un
  campo nuevo, `failureCategory`, junto al `errorCode`.
- No toca `/app/`, la auditoría privada ni otros servicios.

## 2. Vocabulario cerrado de categorías

Once valores, en este orden:

`network_error`, `timeout_page`, `timeout_probe`, `timeout_global`, `timeout_model`, `restricted_access`,
`reproducible_block`, `unprocessable_format`, `internal_failure`, `own_egress_failure`, `undetermined_cause`.

Fuente única: `@desarrolloseguro/core`, módulo `public-audit-v2-failure-category.ts`.

## 3. Causas internas de fallo de trabajo

El worker asigna a cada fallo de trabajo una causa interna cerrada (`PublicAuditFailureCauseV2`). Si un camino no
declara causa, la categoría es `undetermined_cause` (regla 27.1). Causas:

| Causa interna | Origen en el worker | Categoría |
| --- | --- | --- |
| `processor_deadline` | El procesador supera el límite global del trabajo (bucle, rama `deadline`) | `timeout_global` |
| `processor_rejected` | El procesador lanza un error sin causa conocida (bucle, rama `rejected`) | `undetermined_cause` |
| `processor_factory_failed` | No se puede crear el procesador (bucle, `createProcessor`) | `internal_failure` |
| `processor_cleanup_unconfirmed` | El procesador no confirma su parada (bucle, `cleanup_unconfirmed`) | `internal_failure` |
| `processor_result_invalid` | El resultado del procesador no supera la validación del bucle | `internal_failure` |
| `progress_invalid` | Progreso fuera del vocabulario cerrado | `internal_failure` |
| `network_run_failed` | La ejecución de red (transporte) falla sin código cerrado disponible | `undetermined_cause` |
| `assembly_failed` | Fallo de ensamblado o validación del informe en nuestro componente tras una respuesta válida (procesadores y etapa de red) | `internal_failure` |

Reglas aplicadas:

- 27.1: una causa desconocida nunca es `internal_failure` ni `network_error`; va a `undetermined_cause`.
- 27.2: los cuatro tiempos agotados son distintos. Solo `timeout_global` tiene causa hoy; `timeout_page`,
  `timeout_probe` y `timeout_model` están en el vocabulario sin productor en el camino de trabajo fallido.
- 27.3: se clasifica por la fase que falló. Un fallo de parser o componente propio tras respuesta válida es `internal_failure`.
- 27.4: `restricted_access` y `reproducible_block` exigen mismo recurso y fase, dos observaciones independientes,
  respuesta del servidor, ausencia de evidencia de bloqueo por nuestro proxy y cabeceras/fecha conservadas. El código
  actual no conserva esa evidencia; por tanto **ninguna causa produce estas dos categorías**.
- 27.5: fallo del proxy o de la conexión de salida propios es `own_egress_failure`. En el camino de trabajo fallido
  no hay causa de salida propia separable hoy; la categoría queda en el vocabulario sin productor.
- 27.6: un fallo DNS es `network_error` con el texto de DNS. Tampoco hay causa DNS en el camino de trabajo fallido hoy.

Las causas de captura publicadas en los informes incompletos (`captureCauseCode`) no se mapean a categorías: no
producen trabajos fallidos.

## 4. Textos visibles

Los textos son literales aprobados (dictamen 26-27-28 y dictamen 29, parte A, decidido por el abogado el 2026-12-24).
La pantalla muestra el literal completo de la categoría; si ya incluye la frase común no la repite. No se redactan textos nuevos.

| Categoría | Texto visible | Frase común |
| --- | --- | --- |
| `network_error` | «No se pudo establecer la conexión con el servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» (dictamen 29.A; sustituye el literal DNS del 27.6) | Incluida en el literal |
| `timeout_page` | «La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.» | Aparte (pantalla) |
| `timeout_probe` | «No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» | Incluida en el literal |
| `timeout_global` | «No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.» | Aparte (pantalla) |
| `timeout_model` | «No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» | Incluida en el literal |
| `restricted_access` | «Se observó una respuesta que impidió completar el acceso durante la observación. No se ha podido determinar si la causa procede del sitio, de su infraestructura o de la red utilizada.» | Aparte (pantalla) |
| `reproducible_block` | «El acceso fue rechazado de forma reproducible durante la observación. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» (con evidencia acreditada; hoy ninguna causa la produce) | Incluida en el literal |
| `unprocessable_format` | «La respuesta del sitio tenía un formato que no se pudo procesar en esta observación. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» | Incluida en el literal |
| `internal_failure` | «La observación no pudo completarse por un problema técnico de DesarrolloSeguro. Esta comprobación no se ha podido evaluar.» | No (el texto ya indica fallo interno) |
| `own_egress_failure` | «No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.» | No |
| `undetermined_cause` | «No se pudo determinar la causa del fallo de la observación.» | Aparte (pantalla) |

Texto común a todo trabajo fallido, sin informe ni nota (27.7): «De este intento no se emite informe ni nota.»

Frase común (26.2.b y 29.A): «El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.»
La pantalla la muestra como línea aparte solo cuando la categoría impide extraer una conclusión sobre el sitio y su
literal no la incluye ya (`PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE`). Nunca aparece dos veces.
No se muestra en `internal_failure` ni en `own_egress_failure`.

Sin literal aprobado, la pantalla usa el texto genérico de la sección 6. Tras el dictamen 29.A ninguna categoría del
vocabulario carece de literal; el texto genérico queda solo para trabajos anteriores sin categoría.

Pendiente del abogado (dictamen 29, consulta 30): el explicativo de la nota parcial («Una parte sin cifra no se ha medido…»)
y su convivencia con el texto previo. No afecta a los literales de esta sección.

## 5. Persistencia

- Columna `failure_category text` en `public.ds_public_audit_jobs`, nula por defecto.
- `CHECK (failure_category IS NULL OR failure_category IN (<once valores>))`.
- `CHECK (failure_category IS NULL OR state = 'failed')`.
- Escritura: `public.ds_fail_public_audit_with_category(job, lease, error_code, failure_category)`. Valida el
  `errorCode` como hoy y la categoría contra el vocabulario; finaliza el trabajo con `ds_finish_public_audit` y, si
  finaliza, escribe la categoría en la misma transacción. Rechaza valores fuera del vocabulario.
- `public.ds_fail_public_audit` (tres argumentos) delega en `ds_fail_public_audit_with_category` con `undetermined_cause`
  (migración 100, FC1). Sin causa declarada, el trabajo nunca queda `failed` sin categoría.
- Recuperación de leases agotados (`public.ds_recover_expired_public_audits`, tercer intento, `lease_expired`): guarda
  `internal_failure` en la misma escritura (migración 100, FC1). El cierre lo hace el sistema, no un procesador.
- Regla: ningún camino de base de datos o de worker deja un trabajo `failed` con categoría nula. Los trabajos
  anteriores a la migración 100 conservan `NULL` y la pantalla les muestra el texto genérico (sección 6).
- Excepción conocida: la purga de retención (sección 8) vuelve a poner `NULL` en trabajos `failed` con más de 90 días;
  esos trabajos también muestran el texto genérico. Decisión del desarrollador pendiente de confirmar (ver informe FC1).
- Lectura: `public.ds_read_public_audit_failure_category(hostname, job_id)` devuelve la categoría solo si el trabajo
  está `failed` y el dominio no tiene opt-out. Se usa aparte para no cambiar la firma de `ds_read_public_audit_job`.
- Retención: la categoría es evidencia de auditoría de hasta 90 días (27.9), guardada solo como valor cerrado, sin
  detalles de sonda, IP ni trazas. Los detalles técnicos siguen su plazo propio. La purga de la categoría se
  especifica en la sección 8 (decisión del desarrollador, modal de 2026-12-24).

## 6. Compatibilidad

- Trabajos fallidos anteriores a esta migración: `failureCategory` es `null`. La pantalla lo trata como categoría
  desconocida y muestra: «No se pudo determinar la causa del fallo de la observación.»
- Proyección API: `failureCategory` se añade al objeto de estado del trabajo. Es `null` en estados que no son `failed`.
  El parser de la API exige la clave; el de la web la acepta ausente o `null` para no romper clientes existentes.
- `errorCode` no cambia.

## 7. Criterios de aceptación

1. Cada causa interna de la tabla de la sección 3 produce su categoría (test por causa).
2. Ninguna causa produce `restricted_access` ni `reproducible_block`.
3. El bucle y los procesadores asignan causa a cada fallo de trabajo; un fallo sin causa declarada queda `undetermined_cause`.
4. La persistencia rechaza categorías fuera del vocabulario y categorías en trabajos que no están `failed`.
5. La migración se aplica dos veces seguidas sobre PostgreSQL sin error.
6. `ci:verify postgres` pasa en un cluster efímero.
7. La API y la web aceptan trabajos fallidos antiguos con `failureCategory` nulo.
8. La purga pone `failure_category` a `NULL` solo en trabajos `failed` con `finished_at` anterior a 90 días; no borra
   filas ni toca otras columnas (sección 8, pruebas T7c).
9. La purga rechaza un corte más reciente que 90 días y es repetible: la migración 099 se aplica dos veces sin error.
10. El planificador de retención ejecuta la purga en su ciclo diario y, si falla una etapa, registra solo su categoría
    segura (`retention_reports_purge_failed`, `retention_inactive_purge_failed` o
    `retention_failure_category_purge_failed`); las demás etapas se ejecutan igualmente (R1).

## 8. Retención y purga de la categoría (T7c)

Fuente: dictamen 27.9 (90 días) y decisión del desarrollador (modal de 2026-12-24).

- Marca de plazo: `finished_at` de `ds_public_audit_jobs`. Ya la fija `ds_finish_public_audit` al pasar el trabajo a
  `failed` (también en la recuperación de leases agotados). Un trabajo sin `finished_at` no se purga.
- Regla: pasados 90 días desde `finished_at`, `failure_category` pasa a `NULL` en trabajos con `state = 'failed'`. El
  trabajo, su `errorCode` y el resto de columnas se conservan.
- Margen de frontera: el planificador resta un minuto adicional al corte (`FAILED_CATEGORY_BOUNDARY_MARGIN_MS`), porque la
  función compara con `now()` de la base de datos y un reloj de aplicación adelantado produciría
  `public_failure_category_retention_window_not_reached`.
- Función: `public.ds_purge_failed_job_categories(p_cutoff timestamptz) RETURNS integer`, en la migración 099. Sigue el
  patrón de `ds_purge_inactive_public_reports` (024/085): `SECURITY DEFINER`, `SET search_path = pg_catalog, public,
  pg_temp`, `REVOKE ALL FROM PUBLIC`. Lanza `public_failure_category_retention_window_not_reached` si `p_cutoff` es más
  reciente que `now() - 90 días`. Devuelve el número de categorías purgadas.
- Permisos: `EXECUTE` solo para el rol `ds_retention`, en `production-provision-database.ts`. No se conceden `UPDATE`
  sobre la tabla.
- Planificador: `runFailedJobCategoryPurge` en `persistence/src/retention-scheduler.ts`, tercer paso del ciclo diario
  junto a los dos existentes. Un fallo cuenta como `retention_failure_category_purge_failed` sin detalles de la base de datos (R1).
- Diagnóstico: solo el código de categoría y el recuento. Sin hostname, job id, IP ni mensaje de error de base de datos.

Pruebas T7c:

- Unitaria del planificador: consulta con el corte de 90 días más el margen de un minuto y rechaza recuentos no válidos;
  el ciclo ejecuta tres consultas por ciclo.
- SQL en PostgreSQL 19 efímero (`pgvector/pgvector:0.8.7-pg19-trixie`, o `ci:verify postgres` en el cluster de pruebas):
  trabajos fallidos de 89 y 91 días con categoría; solo se limpia el de 91 días; un `complete`/`incomplete` antiguo y un
  `failed` sin categoría no cambian; `errorCode`, `finished_at` y `state` se conservan; la migración 099 se aplica dos
  veces.

## 9. Pantalla del trabajo fallido (T7b)

Vista `/app/v2/?audit-job=…` cuando `state = 'failed'`. Sustituye al aviso rojo con el motivo por `errorCode` (los textos
`PROGRESS_FAILURE_REASONS` no están aprobados y se eliminan). El `errorCode` no se muestra. Solo literales aprobados:
no hay texto nuevo salvo las etiquetas de acción de la sección 9.3 y el texto ERR-1 (dictamen n.º 33) de
`public-audit-v2-stalled-job.md`, que precede a la causa.

### 9.1 Contenido, en orden

1. Cabecera existente: dominio (`h1`) y estado «No se pudo terminar» en tono de aviso (no rojo: un fallo del servicio no
   acredita una conducta del sitio).
2. Tarjeta del fallo (sustituye a la del panel `StageNow` fallido):
   1. Causa: `publicAuditV2FailureCategoryText(failureCategory)` de core, tal cual. `null`, categorías sin literal y
      clave ausente muestran el texto genérico «No se pudo determinar la causa del fallo de la observación.».
   2. Frase común «El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» solo si la
      categoría está en `PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES` o es `null` (causa no determinada). Nunca en
      `internal_failure` ni `own_egress_failure`.
   3. «De este intento no se emite informe ni nota.» siempre.
3. Acciones: «Reintentar» y «Solicitar de nuevo»/historial según 9.3.
4. Horas de inicio y fin (`buildProgressMeta`, sin cambios).

### 9.2 Reglas

- Ninguna categoría se rotula con «Fallo interno» ni «Error de red»; no se atribuye la causa al sitio.
- Sin «cumple», «incumple» ni «vulnerable». La lista de pasos sigue mostrando «Sin información» (el contrato de este
  estado no publica la fase).
- La región `aria-live` anuncia el estado «No se pudo terminar»; la causa va dentro de la tarjeta (`role` por defecto).
- SCSS con los tokens existentes, sin dependencias, sin chunk ni petición nuevos; claro y oscuro; 390 y 1440 px sin
  desbordamiento horizontal.

### 9.3 Reintento y etiquetas de acción

- «Reintentar» pide un análisis nuevo del mismo dominio (`POST …/analysis-requests`) y abre su vista de progreso.
  Un solo envío a la vez; «Reintentando…» mientras envía (`aria-disabled`, conserva el foco); si no se admite, el
  mensaje de `describeAdmissionError` en `role="alert"`. Nunca se reintenta solo.
- Etiquetas de acción «Reintentar» y «Reintentando…»: texto de interfaz, no jurídico, pendiente de confirmación.
  «Solicitar de nuevo» y «Consultar historial» ya existen.

### 9.4 Criterios de aceptación

1. Cada una de las 11 categorías y `null` muestran el texto esperado (literal aprobado o genérico); test por categoría.
2. La frase común aparece solo en las categorías que corresponde y en `null`.
3. «De este intento no se emite informe ni nota.» está siempre y no hay enlace al informe.
4. Ningún `errorCode`, «Fallo interno» ni «Error de red» aparece en el documento.
5. «Reintentar» envía un único POST, navega al trabajo nuevo; con error muestra el motivo y permite repetir.
6. e2e: causa por categoría, reintento correcto y rechazado, teclado, claro/oscuro y 390 px sin desbordamiento.
