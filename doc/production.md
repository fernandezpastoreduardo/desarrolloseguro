# Despliegue aislado

Desarrollo Seguro tiene su propio archivo [`compose.production.yaml`](../compose.production.yaml), servicios, redes internas, volumen PostgreSQL e imágenes. No comparte contenedores, base de datos ni volúmenes con otras aplicaciones.

## Topología

- `development-security-database`: PostgreSQL con pgvector 0.8.7 y TLS, en red interna. El despliegue que sigue activo usa PG17; el Compose preparado para el corte apunta a PG19 sobre Debian 13 y un volumen versionado independiente.
- `development-security-migrate`: aprovisiona la base y aplica migraciones antes de iniciar la API.
- `development-security-api`: API HTTPS en redes internas, sin puerto publicado.
- `development-security-worker`: consume trabajos y solo tiene acceso a PostgreSQL y al socket Unix del coordinador.
- `development-security-processor-auditor`: auditor de procesadores; el worker depende de él (`depends_on`).
- `development-security-runtime-coordinator`: proceso aislado sin red con acceso al socket Docker; crea únicamente executor/broker por trabajo.
- `development-security-retention-scheduler`: scheduler diario con el rol `ds_retention`, sin puertos ni egress. Si su configuración es inválida, emite `retention_scheduler_failed` por stderr con un código catalogado (sin URI, usuario ni contraseña) y termina con código 1.
- `development-security-certification-scheduler`: revisa cada cinco minutos si hay auditorías de certificación de más de 40 minutos y las encola con el rol `ds_retention`, sin puertos ni egress. Si su configuración es inválida, emite `certification_scheduler_failed` por stderr con un código catalogado (sin URI, usuario ni contraseña) y termina con código 1.
- `development-security-web`: Nginx con archivos estáticos y proxy TLS a la API. No publica puertos del host y se une a la red de entrada dedicada `development-security-ingress`.

El proxy público, DNS y certificados externos quedan fuera de este repositorio. Crea antes la red Docker externa `development-security-ingress` como red bridge interna. Conecta a ella únicamente el proxy público y `development-security-web`; no conectes el proxy a `development-security-edge`, porque esa red también contiene la API. Así, el proxy público solo puede alcanzar la web de Desarrollo Seguro y no la API ni PostgreSQL.

La IP de cada visitante llega a la API como `X-Forwarded-For` (Caddy envía en esa cabecera la IP del visitante y nginx añade la IP de Caddy a la cadena). La API la usa para el límite de análisis por IP solo si el peer es de confianza. Por eso `DS_TRUSTED_PROXY_CIDRS` en `compose.production.yaml` incluye dos subredes: `172.29.0.0/24` (edge, nginx) y `172.28.0.0/24` (la red de entrada externa, donde está el Caddy del VPS). La red `development-security-ingress` la crea el VPS fuera de este repositorio; su rango hoy es `172.28.0.0/24`. Si el VPS la recrea con otra subred, actualiza `DS_TRUSTED_PROXY_CIDRS` en el mismo cambio, o los visitantes volverán a compartir un único bucket de límite. Detalle en [api-trusted-proxy-ingress](../agentic-guidelines/desarrollo-seguro/api-trusted-proxy-ingress.md).

Para el Caddy existente del VPS, añade el contenido de [`docker/Caddyfile.development-security`](../docker/Caddyfile.development-security) como bloques adicionales, sin editar los bloques de otros dominios. Primero valida el Caddyfile completo con `caddy validate`; solo después recárgalo con `caddy reload`. El fragmento reenvía únicamente el dominio de Desarrollo Seguro a la web en la red de entrada y deja TLS público en Caddy. Caddy emite HSTS, `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy` una sola vez. Nginx genera la CSP en el build usando hashes de los scripts publicados y SRI en los elementos `<script src>`; no añadas una segunda CSP al fragmento Caddy. DNS debe apuntar el dominio y `www` al VPS; conserva los registros `MX` y `TXT` de correo.

## Arranque

Provisiona en `.secrets/` los archivos requeridos por la sección `secrets` del Compose: credenciales de administrador, migrador, API, worker y retención, token del emisor de insignias, URL de administración, certificados TLS de base y API, y CA interna. `ds_worker` solo recibe funciones de cola y finalización; `ds_retention` solo recibe `ds_purge_expired_reports`, `ds_purge_inactive_public_reports`, `ds_purge_failed_job_categories` y `ds_enqueue_due_certification_scans`, que impiden usar cortes menores de 90 y 30 días (la purga de categorías de fallo también exige 90 días y solo pone a `NULL` la categoría de trabajos V2 `failed` con más de 90 días de antigüedad, sin borrar filas) y encolan únicamente auditorías vencidas de certificaciones activas. La segunda función elimina únicamente informes públicos `on_demand` sin certificación activa y conserva dominios monitorizados e informes certificados. Los procesos `retention-scheduler` y `certification-scheduler` se ejecutan ahora en Compose con el rol dedicado, secretos separados, filesystem de solo lectura, sin puertos y solo en la red interna. Sus fallos se notifican como líneas JSON allowlisted en los logs del contenedor (`event=ds_scheduler_notification`), sin hostname, SQL ni detalles de excepción; los ciclos correctos añaden solo un `affectedCount` entero acotado. El worker ejecuta cada trabajo mediante un executor sin red y un broker restringido a su perfil de transporte. Mantén los archivos fuera de Git y con permisos restrictivos.

El presupuesto del coordinador de análisis es de 210 segundos para completar el escaneo base, la observación Solistos (máximo propio de 120 segundos), la preparación y la limpieza del runtime; el cliente espera 215 segundos para dejar margen al cierre ordenado. Estos márgenes no amplían los límites de solicitudes, datos recibidos, proveedores, contextos ni recursos del navegador. Si se agota el plazo total o la respuesta excede el máximo del protocolo, el informe conserva una categoría diagnóstica acotada (`runtime_execution_timeout` o `executor_response_too_large`) sin registrar payloads ni errores crudos. Las excepciones inesperadas usan `executor_application_failed` y una respuesta que no cumple el esquema usa `executor_response_invalid`.

El broker transmite al executor la evidencia agregada por un socket Unix. El contrato permite documentos oficiales y declaraciones públicas estructuradas; el límite de respuesta IPC es 512 KiB de JSON UTF-8 y se comprueba con una prueba de integración que pasa por el socket. Una carga que exceda el máximo devuelve `response_size_limit_exceeded` con una respuesta pequeña y allowlisted, sin cerrar la conexión de forma opaca.

Las migraciones `054_runtime_failure_phases`, `055_runtime_boundary_diagnostics`, `056_isolated_executor_diagnostics`, `057_worker_composition_diagnostics`, `058_document_discovery_diagnostics` y `059_catalog_rejection_diagnostics` sincronizan la lista SQL permitida con las fases y códigos seguros de toda la ejecución. Esto incluye el proceso aislado, el runtime y el enriquecimiento posterior con el catálogo de proveedores. La migración 058 separa la conversión de documentos de su persistencia en el catálogo; la 059 añade causas internas allowlisted y categorías fijas para SQLSTATE de integridad.

El merge de nuevos documentos de un proveedor conserva los hechos ya revisados en el catálogo y añade, cuando corresponda, los hechos extraídos del documento enlazado.

Si una capa inferior falla sin aportar un diagnóstico seguro y válido, el worker identifica la frontera conocida: creación de sesión runtime, ejecución del executor o limpieza. El estado público conserva una causa operativa acotada sin revelar texto crudo ni detalles internos.

El estado público y los logs del worker distinguen fallos de observación de
navegador, evaluación de privacidad, hallazgos de cookies, comparación de
servicios, acceso inicial a la política, validación de la respuesta, fronteras
del runtime y del executor aislado, auditoría de procesadores y etapas de
lectura, descubrimiento, persistencia y valoración del catálogo de proveedores. La
conversión y el alta de documentos oficiales tienen etapas independientes. Cada
reintento o fallo terminal del executor produce una línea JSON `scan_job_failure`
con `outcome`, `failureCode` y el par `failureDiagnostic.stage`/`code`; consulta
`docker logs` del worker para ver esos datos. Las líneas excluyen mensajes de
excepción, hostnames, identificadores de trabajos y evidencias del sitio.

Antes de desplegar el análisis, prepara la interfaz `br-ds-egress` y comprueba sus filtros exclusivos. Los scripts modifican solo `development-security-egress` y reglas `iptables`/`ip6tables` asociadas a esa interfaz; no configuran UFW ni cambian reglas de otras redes:

```sh
scripts/create-development-security-egress-network.sh create
scripts/configure-development-security-egress-firewall.sh apply
scripts/configure-development-security-egress-firewall.sh verify
scripts/deploy-development-security-analysis.sh
```

Para dominios alojados en este VPS, el firewall permite solo desde `br-ds-egress` las conexiones cuyo destino original sea `DS_HOST_PUBLIC_IPV4` en TCP 80/443. Docker las entrega al proxy web público compartido. Esto hace accesibles las webs públicas servidas por ese proxy desde el analizador; no permite acceso a SSH, correo, bases de datos ni CI. `DS_HOST_PUBLIC_IPV4` es obligatoria y no tiene valor por defecto: define la IPv4 pública del VPS al aplicar y verificar el firewall (si falta o es inválida, el script se detiene). Si cambia la IP pública, actualiza esa variable. Ver `agentic-guidelines/desarrollo-seguro/configuracion-por-variables-de-entorno.md`.

`deploy-development-security-analysis.sh` verifica primero la red y el firewall, construye las imágenes API, web, worker, coordinador, executor y broker, ejecuta solo el migrador de Desarrollo Seguro y actualiza únicamente los servicios API, web, worker, processor-auditor, schedulers y coordinador del proyecto Compose `desarrollo-seguro`. La base de datos se conserva y no se reinicia; tampoco se reconstruyen ni reinician el proxy o servicios de otras aplicaciones. El workflow manual de GitHub Actions está documentado en [ci-cd.md](ci-cd.md); requiere un runner dedicado y aislado. No conecta el worker ni los schedulers a la red de egress ni monta el socket Docker en ellos. El coordinador es el único servicio que monta `/var/run/docker.sock`; su imagen lleva `docker-cli` compatible con Alpine y no depende de la libc del host. Su socket Unix de control se comparte con el worker mediante un volumen dedicado. Tras arrancar, el script muestra como máximo 20 líneas de los dos schedulers; esas líneas solo contienen categorías allowlisted y timestamps del primer ciclo. Después reinicia únicamente esos dos procesos, vuelve a esperar su estado saludable y muestra una segunda tanda acotada para comprobar recuperación sin reiniciar la base ni los servicios públicos. Al instalar esta política por primera vez, valida primero el bloqueo de loopback, redes privadas, el host e IPv6 contra señuelos; verifica HTTP/HTTPS solo desde la red de egress.

`deploy-development-security-analysis.sh` exige antes de cualquier efecto las variables `AUDIT_ALLOWED_NETWORKS` (CIDR de host de la auditoría, sin valor por defecto) y la revisión de release; si falta alguna, se detiene con `development_security_config_missing=<NOMBRE>`. Además, el script ejecuta `configure-development-security-egress-firewall.sh verify`, que exige `DS_HOST_PUBLIC_IPV4` (IPv4 pública del VPS, sin valor por defecto). Ambas variables (`AUDIT_ALLOWED_NETWORKS` y `DS_HOST_PUBLIC_IPV4`) deben definirse en el entorno del wrapper root del servidor, `/usr/local/sbin/development-security-deploy-archive-root`, o bien en sudoers mediante `env_keep`/`Defaults env_keep += "..."` para esas dos variables. Motivo: el deploy de CI entra por SSH y llama con `sudo --non-interactive` al wrapper root (vía `scripts/deploy-development-security-archive-gateway.sh`); `sudo` aplica `env_reset`, así que el workflow no puede pasarlas y no heredan del entorno de la sesión SSH. No las definas en el workflow ni en el repositorio. Después verifica primero la red y el firewall, construye las imágenes API, web, worker, coordinador, executor y broker, ejecuta solo el migrador de Desarrollo Seguro y actualiza únicamente los servicios API, web, worker, schedulers y coordinador del proyecto Compose `desarrollo-seguro`. La base de datos se conserva y no se reinicia; tampoco se reconstruyen ni reinician el proxy o servicios de otras aplicaciones. El workflow manual de GitHub Actions está documentado en [ci-cd.md](ci-cd.md); requiere un runner dedicado y aislado. No conecta el worker ni los schedulers a la red de egress ni monta el socket Docker en ellos. El coordinador es el único servicio que monta `/var/run/docker.sock`; su imagen lleva `docker-cli` compatible con Alpine y no depende de la libc del host. Su socket Unix de control se comparte con el worker mediante un volumen dedicado. Tras arrancar, el script muestra como máximo 20 líneas de los dos schedulers; esas líneas solo contienen categorías allowlisted y timestamps del primer ciclo. Después reinicia únicamente esos dos procesos, vuelve a esperar su estado saludable y muestra una segunda tanda acotada para comprobar recuperación sin reiniciar la base ni los servicios públicos. Al instalar esta política por primera vez, valida primero el bloqueo de loopback, redes privadas, el host e IPv6 contra señuelos; verifica HTTP/HTTPS solo desde la red de egress.

Antes de cualquier build o efecto de Compose, el deploy ejecuta `scripts/development-security-retention.sh --mode apply` (detalle en [`release-and-image-retention.md`](../agentic-guidelines/desarrollo-seguro/release-and-image-retention.md)). Conserva la release actual, toda release que sea `working_dir` de algún contenedor (parado o de otro proyecto) o que contenga el origen de un bind mount, y las 10 más recientes; borra el resto de `/opt/desarrollo-seguro/releases` salvo los directorios sin prefijo `gha-`, que solo se listan como aviso y nunca se borran; si no se pueden leer contenedores, labels o mounts, no borra releases ni tags; borra tags antiguos de los repositorios exactos del proyecto sin uso; y poda la caché de build con `until=168h`. La caché de build se comparte con otros proyectos del daemon (incluido Grumphya), y no se toca nada de ellos por nombre. Nunca ejecuta `system prune`, `volume prune` ni `image prune -a`. Registra el disco antes y después en la salida del deploy. Si tras la poda queda menos del 10 % libre en una medida válida, el deploy aborta con código 3 antes de tocar contenedores. Si una medida no se puede tomar (p. ej. `docker info` falla), se avisa con `development_security_retention_warning disk_unmeasured` y se usa la otra; si no hay ninguna, se avisa y el deploy continúa. Para simular sin borrar: `scripts/development-security-retention.sh --mode dry-run --releases-root /opt/desarrollo-seguro/releases --current <release>`.

### Contacto de seguridad (security.txt)

`https://desarrolloseguro.org/.well-known/security.txt` sale de `docker/security.txt` y va dentro de la imagen `development-security-web`: un despliegue normal lo publica, sin pasos manuales en el VPS ni cambios en Caddy. Antes de la fecha de `Expires`, actualiza esa línea (a un año como máximo) y despliega; si caduca, las pruebas fallan. Contrato en [security-txt](../agentic-guidelines/desarrollo-seguro/security-txt.md). Tras desplegar, `curl -i` sobre esa URL debe dar `200` y `Content-Type: text/plain; charset=utf-8`.

### Cambios que exigen desplegar web y API a la vez

La retirada de cuantías y clasificación sancionadora de los informes V1 cambia a la vez lo que sirve la API y lo que acepta la web. Despliega **web y API en la misma operación**; no actualices solo uno de los dos servicios. Con versiones mezcladas, la web rechaza el informe entero:

- API nueva con web anterior: fallan los informes con hallazgos de cookies o con una contradicción documental con hallazgo legal, porque la web anterior exige la cuantía y la clasificación.
- Web nueva con API anterior: fallan los informes con una contradicción documental con hallazgo legal, porque la web nueva rechaza la cuantía y la clasificación. Los hallazgos de cookies se aceptan en las dos formas.

`scripts/deploy-development-security-analysis.sh` construye las dos imágenes y actualiza ambos servicios en el mismo `up`, así que no necesita pasos añadidos. Una vuelta atrás también debe devolver los dos a la versión anterior. No hace falta migrar la base de datos. Una pestaña de `/app/` abierta antes del despliegue conserva la web anterior hasta que se recargue.

Para actualizar el resto de servicios o iniciar una instalación nueva, conserva además el flujo habitual:

```sh
docker compose -f compose.production.yaml config --quiet
docker compose -f compose.production.yaml up -d --build --wait
```

La ruta raíz `/` y `/desarrollo-seguro/` sirven la página estática inicial; `/app/` sirve el portal de consulta y `/api/desarrollo-seguro/v1/` se reenvía a la API. La persistencia usa el volumen `development-security-postgres`. `docker compose down` conserva los datos; evita `down -v` salvo que quieras borrar deliberadamente la base.

La migración major de PostgreSQL se prepara en [la guía PostgreSQL 17→19](postgresql-major-upgrade.md). CI ejecuta integración en PG19 Trixie y una restauración lógica sintética. El Compose ya reserva `DEVELOPMENT_SECURITY_POSTGRES_VOLUME=development-security-postgres-pg19`, `DEVELOPMENT_SECURITY_POSTGRES_DATA_MOUNT=/var/lib/postgresql` y `DEVELOPMENT_SECURITY_POSTGRES_DATA_DIRECTORY=/var/lib/postgresql/19/docker`. La configuración activa del VPS continúa en PG17 hasta restaurar y verificar el clúster en ese volumen nuevo; no conectes PostgreSQL 19 al volumen PG17.

Para detener los servicios:

```sh
docker compose -f compose.production.yaml down
```

No hay despliegue automático desde CI. Antes de operar un entorno público, prepara y revisa certificados, secretos, proxy, copias de seguridad, monitorización y recuperación.

## Reinicio o recreación de la base de datos

API, worker y schedulers no se detienen si PostgreSQL cierra sus conexiones: cada corte deja en su salida de error una línea `ds_database_pool_error` (proceso, conexión en reposo o en uso, causa y código, sin datos de conexión) y la siguiente consulta abre una conexión nueva. Mientras la base no esté disponible, las consultas fallan y el estado de la API responde 503. Especificación: `agentic-guidelines/desarrollo-seguro/database-pool-errors.md`.

## Página de seguimiento: la cola

Cuando el análisis está en cola, la página muestra arriba «Esperando turno» con cuántos análisis hay por delante y se actualiza sola cada 5 segundos, sin recargar. Si dejas la pestaña en segundo plano, al volver a verla consulta de inmediato. La cola no gasta el tiempo máximo de seguimiento (10 minutos): este empieza a contar cuando arranca el análisis.

## Retención de informes públicos

La purga de 90 días borra el informe aunque lo haya publicado un trabajo V2: el trabajo conserva estado y fechas, sin referencia al informe. Los informes con registro de custodia de evidencia se conservan. La purga de inactividad de 30 días no borra informes publicados. Especificación: `agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md`.
