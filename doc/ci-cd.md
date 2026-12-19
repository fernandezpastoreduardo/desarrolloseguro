# Integración continua

El workflow único [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), llamado **CI/CD Desarrollo Seguro**, corre en pull requests, pushes a `main` y se puede lanzar manualmente. Distribuye en paralelo cinco jobs: quality gates (políticas, migraciones, lint, tipos, tests, build y sandbox), Playwright, integración PostgreSQL, auditoría de dependencias y construcción/escaneo de imágenes. El job de imágenes crea las seis imágenes de producción (API, web, worker, coordinador, executor y broker de egress), construye la candidata PostgreSQL 19 sobre Debian 13, ejecuta un smoke de API con esa base y escanea las seis imágenes de aplicación y la candidata de base de datos. De PostgreSQL se conserva el informe completo; la puerta falla si hay hallazgos altos/críticos con arreglo publicado. El job de integración prueba PostgreSQL 19 y restaura un clúster PG17 sintético a un volumen PG19 independiente. Producción conserva PG17 hasta el corte documentado en [postgresql-major-upgrade.md](postgresql-major-upgrade.md). Los informes JSON se conservan como artefactos de Actions durante 14 días.

El job de calidad instala el Chromium fijado por Playwright antes de ejecutar la suite completa, porque algunos tests del worker abren un navegador local. Sus sockets y archivos temporales usan el directorio del sistema para funcionar tanto en macOS como en Linux.

El gate PostgreSQL prueba su preflight y runner antes de abrir conexión. Exige el opt-in, una URL PostgreSQL a loopback sin query/hash y una base cuyo nombre comience por `development_security_test_`. Después ejecuta `scripts/run-postgres-integration.mjs` en una secuencia deliberada: compila Core y Persistencia; corre cada suite de aprovisionamiento en una invocación Vitest independiente porque sus limpiezas eliminan roles globales; vuelve a aprovisionar roles y esquema con contraseñas sintéticas; corre catálogo y stores con el entorno preparado; y finalmente integra el Worker en el mismo PostgreSQL efímero. El workflow elimina el servicio al finalizar.

El job de Playwright ejecuta también `pnpm test:lighthouse`; el laboratorio compila la app y abre un preview local servido en loopback. Mide `/app/`, `/app/v2/`, la portada y una página por plantilla de las vistas públicas (contenido, política, Actualidad, artículo y verificación). En todas, Rendimiento, Accesibilidad y Buenas prácticas requieren al menos 96 en escritorio y móvil; SEO se calcula y se informa, pero no bloquea `/app/` mientras conserve `noindex`. El laboratorio rechaza solicitudes a terceros y borra sus informes JSON al terminar.

El gate LAB-04 ejecuta los artefactos de producción en un stack Docker aislado y recorre la interfaz, la cola, el worker, la persistencia y el informe final. Si falla, conserva en la salida de Actions el log acotado del navegador sintético junto a los logs del API, worker y coordinador y el estado del trabajo de prueba. Estos diagnósticos permiten ubicar el tramo roto sin registrar contenido de un dominio auditado.

La auditoría de dependencias usa dos umbrales. Las dependencias de producción bloquean con severidad alta o crítica; las dependencias de desarrollo bloquean con severidad crítica y dejan visibles las alertas altas sin parche upstream. Así una herramienta de test o build vulnerable no se confunde con código que se vaya a ejecutar en el VPS, pero tampoco desaparece del resultado. La política se comprueba antes de ejecutar la auditoría mediante `scripts/test-development-security-dependency-audit-policy.mjs`.

El worker ejecuta Lighthouse en producción. Su cadena `lighthouse → @sentry/node → glob` usa el override del workspace para fijar `minimatch` en `11.0.10`, que corrige CVE-2026-140008 y los avisos posteriores GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75 y GHSA-3924-r96c-gp9w. El gate escanea las imágenes de producción construidas desde cero con Trivy 0.76.2 y bloquea vulnerabilidades altas o críticas; no se omite la alerta de una dependencia transitiva con versión corregida disponible. Hay una única excepción temporal y acotada, definida en `scripts/trivy-report-summary.mjs`: CVE-2026-150246 (paquetes `login` y `passwd` de `shadow`) solo en la imagen `desarrolloseguro-privacy-browser`, con caducidad el 2026-12-21. Ubuntu 24.04 la declara corregida en la versión que ya lleva la imagen, así que el aviso parece un desfase de la base de Trivy, y el contenedor no ejecuta `usermod` con datos externos. Decidida por el desarrollador para no frenar los despliegues del piloto (con `noindex`). El desarrollador decidió el 2026-12-18 mantenerla en periodos de 24 h mientras no exista parche aplicable: en cada renovación se comprueba si lo hay. Ese día se verificó que Ubuntu noble sigue declarando corregida la versión instalada, `1:4.13+dfsg1-4ubuntu3.4`, y que no hay versión más nueva. El 2026-12-19 se volvió a verificar lo mismo (sin parche aplicable; Trivy sigue señalándola). Pasada la fecha de caducidad deja de aplicarse y el hallazgo vuelve a bloquear.

La auditoría D conserva un preflight independiente (`pnpm audit:preflight`) y el perfil Compose `internal-audit` de ejecución manual. El perfil completo no arranca por push ni por deploy normal. En cambio, cuando el auditor aislado de procesadores está habilitado, los informes de Grumphya ejecutan los 14 criterios en cada renovación horaria o solicitud bajo demanda. Si no se obtiene un resumen vigente, la ficha pública muestra «En revisión» y un diagnóstico técnico separado cuando existe: etapa, operaciones completadas o código categórico de transporte/ejecución. No se inventa el recuento si el transporte no permite conocer la configuración. El diagnóstico no modifica los 14 estados ni su puntuación y no se adjunta a otros dominios. Los gates exigen claves de JWT y atestación, `kid`s activos y redes exactas, y rechazan redes abiertas o ficheros de claves con permisos de grupo/otros.

Para iniciarlo manualmente, abre `Actions > CI/CD Desarrollo Seguro > Run workflow` y selecciona `main`. La casilla **Autorizar el deploy de Desarrollo Seguro a desarrolloseguro.org** está desmarcada por defecto. El job **Deploy Desarrollo Seguro** solo corre si la marcas y el commit de `main` ya tiene una ejecución de CI por push en verde (cinco gates); el deploy no los repite y, si no hay CI verde para ese commit, falla con `development_security_deploy_ci_not_green` antes de usar ningún secreto. Para volver a ejecutar los gates sobre `main`, relanza la ejecución del push. Como las bases de vulnerabilidades cambian a diario, el dispatch ejecuta además la auditoría de dependencias y un reescaneo Trivy del `pnpm-lock.yaml` con datos actuales, y el deploy depende de ambos. Los paquetes del sistema de las imágenes solo se escanean en el CI del push. Ejecutar el flujo en un pull request o por push nunca despliega. El deploy usa un runner GitHub-hosted efímero y requiere los secretos `DS_DEPLOY_HOST`, `DS_DEPLOY_SSH_KEY` y `DS_DEPLOY_KNOWN_HOSTS` en el environment `desarrollo-seguro-production`. La clave SSH solo permite ejecutar el gateway restringido de despliegue, que valida el comando, tamaño y rutas del archivo recibido antes de extraerlo en un release dedicado. El coordinador de ejecución se inicia y se espera saludable antes que el worker de análisis, para que el worker no consuma trabajos sin tener disponible su socket. Después comprueba HTTPS y la salud de la API con reintentos.

El script de despliegue fuerza `COMPOSE_PROFILES` vacío y mantiene
`DEVELOPMENT_SECURITY_AUDIT_ENABLED=false`, por lo que el perfil de auditoría
privada completa `internal-audit` no se hereda ni se arranca en un deploy
normal. El lector aislado del inventario de procesadores y la proyección de auditoría
privada se habilitan por `DEVELOPMENT_SECURITY_PROCESSOR_TRANSPARENCY_ENABLED`;
el script inicia explícitamente `development-security-processor-auditor` y
espera a que su healthcheck confirme el socket antes de actualizar el worker.
Esto es necesario porque el `up` del worker usa `--no-deps` y no inicia sus
dependencias. El auditor monta únicamente las dos claves necesarias desde
`/opt/desarrollo-seguro/audit-secrets` y usa la ACL
de egress exacta confirmada `172.30.0.1/32`. El inventario conserva scope
`privacy`; la operación adicional ejecuta las siete rutas D allowlisted con
scopes acotados y devuelve solo los 14 estados públicos, nunca el informe
privado ni su puntuación. La prueba de despliegue requiere un informe
`domain-ethics-v6` con 8/8 criterios éticos evaluados. Si el inventario de
Grumphya queda `unknown` por error del auditor externo, el smoke conserva ese
estado en el informe y escribe un diagnóstico no bloqueante; no lo convierte
en resultado favorable ni hace depender el deploy de Desarrollo Seguro de la
disponibilidad de Grumphya. Los errores del propio escáner, la cobertura
incompleta y los fallos de salud de Desarrollo Seguro sí bloquean. Una falta
de divulgación o inventario incompleto de Grumphya es un hallazgo concluyente,
no un fallo de observabilidad.
La sonda manual de egress y su procedimiento están en
[internal-audit-egress-runbook.md](internal-audit-egress-runbook.md); no forman
parte de CI ni consumen minutos de GitHub.

Durante el provisionamiento de cada deploy, después de aplicar migraciones y antes de actualizar servicios, se avanza el epoch global de admisión. Los trabajos encolados antes del deploy dejan de consumir la caché de 60 minutos y el cooldown de 24 horas para cualquier URL, aunque terminen después; el informe histórico no se borra y no se inician análisis automáticamente. Los límites de solicitudes, cola y un trabajo solicitado activo por hostname siguen vigentes, para que quien prueba producción pueda pedir un informe nuevo con el código desplegado.

Después del deploy, el workflow comprueba que `www.desarrolloseguro.org` redirige a `https://desarrolloseguro.org/` sin exponer puertos internos y solicita análisis autorizados de `grumphya.com/` y `desarrolloseguro.org/`. Ambos informes deben usar `domain-v5-network-adapter-2`, incluir diez comprobaciones, al menos cinco observaciones concluyentes, métricas de rendimiento completas para móvil y escritorio y una matriz TLS 1.0–1.3 completa (cada versión debe aportar aceptación booleana o un código de sonda acotado). También se exige `domain-ethics-v6` con ocho criterios evaluados, evaluación pública de políticas y comparación pública de servicios externos presentes. En el informe de Grumphya, un error del auditor al obtener el inventario backend se conserva como `unknown` y se imprime como diagnóstico no bloqueante: no se convierte en resultado favorable ni bloquea un despliegue de Desarrollo Seguro. Los fallos de cobertura, análisis y salud del propio Desarrollo Seguro siguen bloqueando. El informe propio debe acreditar 100/100 en Ética, Privacidad y Global, con el registro versionado del release como evidencia de procesadores. Si la URL objetivo está bloqueada temporalmente porque otra ruta del mismo hostname ocupa el slot, el smoke espera y vuelve a solicitarla; solo reutiliza un informe cuando la misma URL ya tiene una evaluación válida. Un `unknown` de transporte es válido cuando conserva la matriz diagnóstica TLS; no se confunde una versión que no pudo negociar con una ausencia de evidencia. Si el análisis termina con error, el worker conserva solo la fase, categoría operativa y códigos de las pruebas de red fallidas; el smoke los imprime en la línea de error. No se almacenan mensajes, rutas, salida de Docker ni contenido del dominio.


El worker también escribe una línea JSON `scan_job_error` cuando una excepción impide completar el trabajo. Su `code` pertenece a una lista fija (`scan_run_insert_failed`, `scan_profile_controls_incomplete`, `worker_processing_failed`, entre otros) y añade una fase fija (`preflight`, `lease_recovery`, `claim`, `validate_job`, `execute`, `persist_failure`, `validate_result` o `persist_success`). Cuando el executor falla y el trabajo se reintenta o termina, `scan_job_failure` registra `outcome`, `failureCode` y el diagnóstico allowlisted `stage`/`code`. Las fases separan observación del navegador, evaluación de privacidad, hallazgos de cookies, comparación de servicios, acceso inicial a la política y validación de la respuesta. Ninguna línea registra el mensaje de excepción, hostname, identificadores, rutas, SQL ni contenido del dominio. En una incidencia, consulta estas líneas con `docker logs` del servicio worker para distinguir el subsistema; no se debe interpretar `worker_lease_expired` como la causa raíz sin evidencia de la fase correspondiente.

El consumidor V2 del worker escribe, además, una línea JSON `public_audit_v2_diagnostic` por cada diagnóstico del bucle (`claim`, `heartbeat`, `progress`, `processor`, `publish` o `fail`). Lleva `jobId` cuando el trabajo ya está reclamado y `code` de la lista cerrada del bucle. Si el código es `public_browser_observation_incomplete`, incluye `browserCodes` con códigos cerrados de la observación con navegador (por ejemplo `navigation_timeout` o `proxy_missing`). Nunca se escriben URLs, cuerpos, cabeceras ni otros datos del usuario: cualquier campo o valor fuera de esas listas se descarta. Con `docker logs` del worker, filtra por `public_audit_v2_diagnostic` para ver por qué una captura de navegador llegó como `capture_observation_incomplete`.

El coordinador runtime registra también una traza JSON por solicitud con `request_accepted`, `runner_started`, `runner_completed` o `runner_failed`, y `response_sent`. La correlación usa solo el UUID del protocolo y los diagnósticos son códigos categóricos permitidos; no se escriben hostname, URL, payload ni texto crudo de errores. LAB-04 comprueba el reintento después de recrear el coordinador, su readiness mediante conexión real al socket y la llegada del trabajo a persistencia y presentación del informe. Estas trazas acotan si el fallo estuvo en la admisión del coordinador, ejecución del runner o respuesta al Worker.

Una falla en `persist_success` significa que la observación terminó pero el worker no pudo guardar el informe. El worker registra el fallo en el job y aplica los reintentos acotados; no debe dejarlo activo hasta la recuperación de la lease. Comprueba el error acotado de PostgreSQL y contrasta los validadores SQL de persistencia con los parsers TypeScript del mismo contrato. Al ampliar un contrato, añade una migración incremental y una regresión PostgreSQL que guarde y vuelva a leer la nueva forma; no corrijas solo el parser de aplicación.

El frontend de Vite y el Sass del sitio público se sirven con nombres de archivo que incorporan un hash de contenido y pueden almacenarse como inmutables. La página HTML de la app y las páginas públicas responden `Cache-Control: no-store`; también se mantiene `/app/site.css` como alias sin caché para páginas antiguas. La integración del sello conserva su URL estable y se sirve sin caché para que el embed de `grumphya.com` reciba cambios sin editar su snippet.

El usuario SSH `dsdeploy` no tiene shell interactiva ni acceso a Docker. Su clave se restringe con `command=` y `restrict` en `authorized_keys`; el único comando permitido usa un gateway root-owned y sudoers limita `sudo` al gateway de recepción. La clave privada, la huella del host y el host solo se guardan en el environment dedicado. No configures secretos de otras aplicaciones en ese environment.

SonarQube Community Build se ejecuta solo en el equipo de desarrollo; GitHub Actions no intenta conectarse a `localhost` ni recibe sus análisis. La política de TDD y el flujo local están descritos en [test-driven-development.md](test-driven-development.md) y [sonarqube-local.md](sonarqube-local.md).

Comprobaciones locales:

```sh
pnpm install --frozen-lockfile
pnpm ci:verify
```

El paso PostgreSQL usa una base efímera del workflow. Los resultados de CI describen el commit probado; solo un job `Deploy Desarrollo Seguro` finalizado con éxito acredita que el gateway publicó ese commit y que respondieron la web y la API.


El perfil `domain-v4` añade la comprobación de transparencia de las políticas
públicas (`DS-PRIV-04`). El worker sigue enlaces públicos HTTPS a documentos de
privacidad, cookies, condiciones e información legal, incluidos los de
proveedores enlazados por esas páginas, con DNS/IP fijados y límites por perfil.
La ausencia de información exigible o la denegación explícita es un fallo de
transparencia; los fallos propios de red o del auditor quedan en revisión. La
evidencia persistida contiene solo contadores y estados agregados. Véase
[transparencia de políticas públicas](transparencia-politicas-publicas.md).

Los builds Docker comparten un store de pnpm mediante una caché BuildKit (`--mount=type=cache`) para no descargar varias veces las mismas dependencias dentro del job de imágenes. La caché no se conserva entre ejecuciones ni cubre las capas de parches del sistema, que se reconstruyen siempre con `--pull` para que Trivy vea el estado real.

## Rollback de los flags V2

Desde el 2026-12-17 los flags públicos de V2 (`DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED`, `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` y `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`) están activados en producción: su valor por defecto en `compose.production.yaml` es `true`. Para apagarlos, usa el procedimiento de apagado en caliente de esta sección, que sirve para todos los flags V2. Apagar el consumidor deja los análisis solicitados en cola; apagar la admisión devuelve 404 en las rutas de solicitud. `/app/` (V1) y la auditoría privada no dependen de estos flags y no cambian al apagarlos.

`DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` activa la medición sin cookies antes de elegir (coincidencia de identificadores enviados a proveedores con valores guardados). Está **activado** en producción desde el 2026-12-18 (`:-true` en coordinador y worker de `compose.production.yaml`, por decisión del desarrollador) y solo tiene efecto si `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` vale `true`. Con la bandera abierta el análisis V2 añade hasta ~45 s (30 s de la prueba «repetido» antes de elegir y 15 s de la prueba tras rechazar), con presupuesto aislado del principal. Con `false` el campo `cookielessIdentifier` no aparece y el informe no cambia.

Apagado en caliente (procedimiento común a todos los flags V2: `DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED`, `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED`, `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`, `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` y `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED`): define la variable correspondiente en `false` en el entorno desde el que el servidor ejecuta Compose (o en su `.env`) y recrea el coordinador y el worker, sin tocar el resto de servicios:

```bash
docker compose -f compose.production.yaml up -d --force-recreate development-security-runtime-coordinator development-security-worker
```

Para volver a activarlo, quita la variable o pon `true` y repite la recreación. Vía permanente, alternativa al apagado en caliente: cambia el valor por defecto `:-true` de cada flag a `false` en `compose.production.yaml` y redespliega. Ver `doc/public-audit-v2-browser-observation.md`.

`DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED` activa la petición de la observación posterior al rechazo del consentimiento. Está activado en producción desde 2026-12-18 (`:-true` en coordinador y worker de `compose.production.yaml`) y solo tiene efecto si `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` vale `true`. Con el valor `false` el informe vuelve a ser el anterior, sin fase «tras rechazar». Apagado: mismo procedimiento de apagado en caliente de esta sección; no requiere cambios en `/app/`.

`DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED` activa la etapa de rendimiento de la portada (dos perfiles, móvil y escritorio, medidos en laboratorio propio). Solo tiene efecto si `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` vale `true`; solo se declara en el servicio worker de `compose.production.yaml`, con `:-true` por decisión del desarrollador (piloto con `noindex` y sin usuarios reales). Con `false` no se abre ningún contexto de rendimiento y el informe no cambia. Detalle en [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md#rendimiento-de-la-portada-piloto).

`DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED` activa la lectura del panel de opciones de interés legítimo (pieza A) antes de elegir y tras rechazar. Su valor por defecto es `false` y solo se declara en el servicio worker de `compose.production.yaml`, no en el coordinador: el worker es quien pide la lectura y el coordinador la ejecuta sin cambiar nada del navegador. Con la bandera apagada el informe no cambia. Con ella encendida, el informe añade solo el hecho inicial aprobado (campo opcional `legitimateInterestOptions`). Está apagada en producción.

Limitación vigente: el respaldo con Luna (clasificación asistida de controles de rechazo) no está implementado. Si el localizador determinista no encuentra un control de rechazo claro, el informe no publica fase «tras rechazar» (`control_not_found`) y no se afirma nada sobre el sitio.
