# Volcado persistente de logs de aplicación y evidencias

> Estado: **especificación aprobada en lo técnico por el desarrollador el
> 2026-12-24** (decisiones D1 a D9 cerradas en §13). Autoriza la implementación
> por lotes P1 (esta especificación), P2 (volcado en el host) y P3 (límites de
> logs en Compose y `access_log off` en nginx). El apartado de logs de la política
> de privacidad **no se modifica** en estos lotes: queda pendiente de la Consulta
> 26.4 (§11). Nada se despliega ni se instala en el VPS desde el repositorio.

Fuentes normativas: dictamen #25 §1 (logs persistentes) y dictamen #24 §5
(régimen provisional de logs), ambos en la memoria de sesión del desarrollador.
Decisión del desarrollador (2026-12-24): el alcance del volcado es **solo logs de
la aplicación y evidencias; sin log de acceso de nginx**.

## 1. Finalidad

Conservar, durante un plazo máximo de 30 días como regla general (ver §8 y §17.1), las trazas de la aplicación que
permiten **ejecutar, reproducir, proteger y documentar un análisis** y atender
reclamaciones. El volcado no es un sistema de observabilidad: los logs
operativos siguen en `docker logs` para diagnóstico en vivo.

Finalidades excluidas: analítica de usuarios, perfilado, marketing, depuración
de cuerpos HTTP o cualquier uso fuera de auditoría, seguridad y defensa de
reclamaciones.

Reglas del abogado que esta especificación debe cumplir:

- Evidencias de auditoría, trazas de seguridad y registros para reproducir un
  análisis: **máximo 90 días**.
- Metadatos agregados o anonimizados: hasta 90 días.
- Ampliación solo por **legal hold** documentado y limitado al caso.
- Finalidad documentada, plazo máximo, acceso restringido, cifrado, integridad
  por hash, separación entre logs operativos y evidencias, eliminación
  automática, exclusión de secretos y de datos innecesarios.
- Sin tokens, cookies, cabeceras `Authorization`, cuerpos de petición ni valores
  completos de identificadores.
- Ningún volcado ilimitado en el tiempo.

## 2. Qué entra y qué no

### 2.1 Entra (lista cerrada, por servicio de `compose.production.yaml`)

Principio: **denegación por defecto**. Solo se conservan líneas que cumplen una
entrada de esta lista. Cualquier otra línea se descarta y se cuenta.

| Servicio Compose | Origen en el código | Eventos que entran | Campos conservados |
|---|---|---|---|
| `development-security-worker` | `scan-job-telemetry.ts` (stdout, JSON) | `scan_job_outcome` | `type`, `outcome`, `durationMs` |
| | | `scan_job_failure` | `type`, `outcome`, `failureCode`, `failureDiagnostic` (`stage`, `code`), `durationMs` |
| | | `scan_job_error` | `type`, `code`, `stage`, `hostname`, `profileVersion`, `jobId` truncado (ver §4), `exception` solo si vuelve a pasar la allowlist, `durationMs` |
| | stderr | `scan_worker_startup_or_shutdown_failed` | línea exacta |
| `development-security-retention-scheduler` | `scheduler-notification.ts` (stdout y stderr, JSON) | `ds_scheduler_notification` | `event`, `category`, `observedAt`, `affectedCount` si existe |
| `development-security-certification-scheduler` | igual | igual | igual |
| `development-security-api` | `main.ts` (stderr) | `development_security_api_startup_failed category=<token>` | línea exacta con token allowlisted |
| | Nest `Logger` en `public-scan.service.ts` | `PUBLIC_SCAN_READ_FAILED`, `PUBLIC_SCAN_ADMISSION_FAILED` | solo el mensaje constante, sin contexto de petición |

El campo `observedAt` de `ds_scheduler_notification` y el prefijo de tiempo que
Docker añade con `--timestamps` son la marca temporal del evento. Las líneas de
`scan_job_*` no llevan marca propia; se usa la de Docker (RFC 3339, UTC).

Pendiente de inventario antes de implementar (por defecto **no entran**):
`development-security-runtime-coordinator`, `development-security-processor-auditor`
y el evento `public-audit-v2-diagnostic` de `public-audit-v2-diagnostic-telemetry.ts`.
Entrarán solo cuando se revise su esquema y se añada su tipo a la allowlist.

Evidencias en base de datos: la tabla
`ds_public_audit_evidence_retention_events` es inmutable y tiene su propio
ciclo, pero **no entra en el volcado por defecto**. Ver decisión D7.

### 2.2 No entra

- Todo `development-security-web` (nginx): access log y error log. Decisión
  del desarrollador. Ver hueco H1, que es el más grave.
- `development-security-database` (PostgreSQL): sus logs pueden contener SQL con
  parámetros en errores. Fuera hasta un análisis propio.
- `development-security-migrate`, `development-security-internal-audit` (perfil
  desactivado en despliegue normal).
- Contenedores efímeros de runtime (executor, broker, privacy-browser,
  privacy-egress): los crea el coordinador con `docker run` y se borran al
  terminar. Sus logs no se capturan (hueco H4).
- Cualquier contenedor que no sea un servicio del proyecto Compose
  `desarrollo-seguro`. Se fuerza con `--project-name desarrollo-seguro` y
  `docker compose logs <servicios explícitos>`.
- Cabeceras HTTP, cookies, `Authorization`, cuerpos, query strings, URLs
  completas, IPs de visitantes (la API no las escribe en logs; el limitador
  las mantiene solo en memoria), mensajes de excepción sin allowlist, rutas
  locales, SQL, payloads del navegador o del executor.

## 3. Mecanismo de volcado en el despliegue

### 3.1 Momento

El volcado se ejecuta en `scripts/deploy-development-security-analysis.sh`
**después de las comprobaciones de red y firewall y antes de cualquier `up` o
`build` que recree contenedores**. Motivo: `docker compose up` que recrea un
contenedor descarta su log `json-file`. Si el volcado va después, esas líneas se
pierden.

**Estado (P4, 2026-12-24):** integrado en el script con orden `verify` → `dump` →
`rotate` y código de salida 3 ante cualquier fallo; las variables `DS_LOG_DUMP_*`
se exigen sin valores por defecto (código 2). Probado solo con dobles en
`scripts/deploy-development-security-analysis.spec.mjs` (6 pruebas). No se ha
ejecutado ningún despliegue. La purga por antigüedad no está en el despliegue.

Política de fallo: **fail-closed** (decidido 2026-12-24, D5). Si el volcado falla,
se avisa, el despliegue se detiene antes de recrear contenedores y **no se borra
nada**. Ver D5.

### 3.2 Piezas

Todo el proceso se reparte en módulos pequeños. Cada uno se prueba por separado.

| Módulo | Responsabilidad | Entradas / salidas |
|---|---|---|
| `M1 allowlist` | Tabla de servicios, tipos, campos y patrones de texto permitidos | Constante versionada, sin I/O |
| `M2 redact-line` | Parsea una línea, valida, proyecta campos, trunca `jobId`, rechaza tokens prohibidos | línea → registro o descarte con categoría |
| `M3 partition` | Asigna cada registro a su día UTC | registro → fichero diario |
| `M4 redact-cli` | Lee stdin, aplica M2/M3, escribe en el spool en claro (solo RAM), imprime contadores | corre en contenedor one-shot sin red |
| `M5 dump` (shell) | Watermark, `docker compose logs`, contenedor one-shot, cifrado con `openssl`, hash, manifiesto | host, root |
| `M6 verify` (shell) | Recalcula hashes del manifiesto y comprueba la cadena | solo lectura |
| `M7 rotate` (shell) | Borrado a 90 días y aplicación de legal holds | host, root |

### 3.3 Flujo de `M5 dump`

1. Verificar variables (§3.4), permisos de directorios y que el spool está montado
   como `tmpfs`. Si no, fallo.
2. Verificar el manifiesto (`M6`). Si falla, fallo; no se escribe nada nuevo.
3. Leer el watermark (última marca procesada). Calcular
   `since = max(watermark, ahora - 90 días)`. Primera ejecución: `since = ahora - 90 días`.
4. `docker compose --project-name desarrollo-seguro -f compose.production.yaml logs --no-color --timestamps --since <since> <servicios permitidos>` y se canaliza a:
5. `docker run --rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges --tmpfs /tmp --mount type=bind,src=<DS_LOG_DUMP_SPOOL_DIR>,dst=/spool --label com.desarrolloseguro.ephemeral=<runId> <imagen API> node <entrada M4> --out /spool`.
   El contenedor **no monta el socket Docker, ni la base de datos, ni secretos,
   ni el directorio de volcados**. Solo escribe en el spool.
6. Por cada fichero diario del spool: cifrar (§5), calcular SHA-256 del fichero
   cifrado, añadir una línea al manifiesto, y borrar el fichero en claro del spool.
7. Actualizar el watermark solo si todo lo anterior ha terminado bien. Guardar
   también los hashes de las líneas con la marca exacta del watermark, para no
   duplicar en la siguiente ejecución.
8. Imprimir solo contadores: `dumped`, `droppedUnknownType`, `droppedInvalid`,
   `droppedForbidden`, `files`. Nunca líneas ni nombres de dominio.

Los contadores van al log de despliegue. Ese log no debe contener contenido de
evidencias.

### 3.4 Variables de entorno (valores fuera del repositorio)

El repositorio no contiene rutas reales, IP del VPS ni nombres de disco. Los
valores viven en el fichero de entorno del host, fuera de Git.

| Variable | Contenido |
|---|---|
| `DS_LOG_DUMP_DIR` | Directorio de volcados cifrados. Modo `0700`, propiedad root. |
| `DS_LOG_DUMP_STATE_DIR` | Watermark, manifiesto y holds. Modo `0700`, root. Puede ser subdirectorio de `DS_LOG_DUMP_DIR`. |
| `DS_LOG_DUMP_SPOOL_DIR` | Punto de montaje `tmpfs` en el host (RAM), tamaño suficiente para un día, modo `0700`. Nunca disco. |
| `DS_LOG_DUMP_KEY_FILE` | Certificado público del destinatario (opción B, adoptada). En el VPS solo existe esta ruta. Ver §5.2. |
| `DS_LOG_DUMP_PRIVATE_KEY_FILE` | Clave privada. Solo en el equipo del desarrollador, nunca en el VPS ni en el repositorio. Ver D1. |

El despliegue monta `tmpfs` en `DS_LOG_DUMP_SPOOL_DIR` si no está montado. El
tamaño se fija en la implementación según el volumen medido.

## 4. Campos y redacción

Reglas aplicadas por `M2` a cada línea, en este orden:

1. **Tipo de línea.** Si no es JSON válido y no coincide con una línea de texto
   exacta de §2.1, se descarta (`droppedInvalid`). No se intenta reparar.
2. **Tipo permitido.** Si el campo `type` (o `event`) no está en la allowlist, se
   descarta (`droppedUnknownType`).
3. **Proyección.** Solo se copian las claves listadas en §2.1. Claves
   desconocidas se eliminan sin error.
4. **Validación de valores.** Cada valor se valida con su patrón:
   - `hostname`: `^[a-z0-9.-]{1,253}$`. Es el dominio examinado, que el abogado
     permite. Se mantiene.
   - `profileVersion`: `^[a-z0-9-]{1,64}$`.
   - `code`, `stage`, `failureCode`, `outcome`, `category`: solo valores de la
     lista cerrada del código fuente. Un valor fuera de ella descarta la línea.
   - `durationMs`, `affectedCount`: enteros seguros no negativos.
   - `exception`: se conserva solo si pasa de nuevo `isSafeException`. Si no,
     se elimina el campo.
5. **Truncado de identificadores.** `jobId` (UUID completo) se reduce a sus
   8 primeros caracteres hexadecimales. Es decisión D6.
6. **Rechazo de material prohibido (defensa en profundidad).** Si cualquier valor
   o la línea entera contiene `?`, `#`, `@`, `://`, `Authorization`, `Cookie`,
   `Set-Cookie`, `token`, `secret`, `password`, `Bearer`, `/home/`, `/opt/`,
   `/var/`, la línea completa se descarta y se cuenta como `droppedForbidden`.
   El filtro es pequeño, conservador y cubierto por pruebas. No es una garantía
   de ausencia.
7. **Salida.** Una línea NDJSON con claves en orden fijo:
   `{"ts": "<RFC3339 UTC de Docker>", "service": "<servicio>", "record": {...}}`.
   El nombre del servicio sale del mapa de §2.1, no del texto de la línea.

Pruebas de M2 (tabla): cada tipo permitido pasa; cada tipo no permitido se
descarta; una clave extra se elimina; un `hostname` inválido descarta la línea;
un `jobId` se trunca; un `exception` no allowlisted se elimina; un token o URL
descarta la línea; una línea de texto no allowlisted se descarta; un JSON
malformado se descarta.

## 5. Cifrado en reposo

### 5.1 Opción A, simétrica (no adoptada; ver D1)

- Herramienta: `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -md sha256
  -pass file:<DS_LOG_DUMP_KEY_FILE>`. `openssl` ya lo usa
  `deploy-development-security-analysis.sh` para generar el token de badge.
- Clave: 32 bytes aleatorios generados con `openssl rand -hex 32`, en un fichero
  `0400` root dentro del directorio de secretos del host, fuera de
  `DS_LOG_DUMP_DIR` y fuera de cualquier copia que incluya los volcados.
- Descifrado (solo para revisión autorizada, fuera del VPS):
  `openssl cms -decrypt -binary -inform DER -in <fichero>.cms -recip <cert> -inkey <clave privada> -out <salida>`.

Qué protege, de forma real:
- Copias de `DS_LOG_DUMP_DIR` que salen del VPS sin su clave (snapshot del
  disco, copia de seguridad de datos, sincronización, cuenta de almacenamiento
  mal configurada). Sin la clave, el contenido no es legible.
- Lectura del fichero por usuarios sin privilegios del host, si los permisos
  fallan.

Qué **no** protege:
- Un atacante con root en el VPS. La clave está en el mismo host y root la
  lee. Tampoco protege frente a un atacante que obtenga a la vez el directorio
  y la clave.

### 5.2 Opción adoptada: B, asimétrica con `openssl cms` (decidido 2026-12-24)

- El VPS solo tiene el **certificado público**. Cifra con
  `openssl cms -encrypt -binary -aes256 -recip <cert> -in <x> -outform DER -out <x>.cms`.
  `cms` es cifrado híbrido: una clave de sesión aleatoria por fichero, envuelta
  con la clave pública. No se usa `rsautl` (límite de tamaño de RSA) ni se cifra
  el contenido con RSA directamente.
- **Integridad.** AES-256-CBC dentro de CMS no garantiza por sí solo detectar
  manipulación. La integridad la dan el SHA-256 del fichero cifrado y el manifiesto
  encadenado de §6, que se verifican sin clave privada.
- La clave privada vive **fuera del VPS** (equipo del desarrollador, sin copia
  en el repositorio). Descifra con `openssl cms -decrypt -recip <cert> -inkey <clave>`.
- Qué protege: que un VPS comprometido no pueda leer evidencias ya volcadas.
  Es la única opción que protege de root en el VPS.
- Coste: el desarrollador debe custodiar la clave privada. Si la pierde, las
  evidencias son ilegibles. Si la expone, todo el histórico queda expuesto.
  Requiere procedimiento de revocación y rotación de clave, y el descifrado
  pasa a ser una operación manual.

La versión 1 **solo implementa la opción B**. La opción A queda sin implementar:
no se acepta una clave simétrica en el VPS.

### 5.3 Sin opción defendible

No se propone cifrado sin clave ni clave en el repositorio ni en variables del
contenedor de la aplicación. No se propone usar `journald` ni servicios
externos de logs, porque suponen dependencias o transferencias nuevas.

## 6. Integridad

- **Hash por fichero cifrado.** Al crear cada `events-YYYY-MM-DD-<runId>.jsonl.enc`,
  se calcula su SHA-256 y se añade al manifiesto. Verificable sin clave.
- **Manifiesto encadenado.** `manifest.tsv` (un registro por línea, solo se añade)
  guarda: `utcDate`, `runId`, `file`, `sha256`, `bytes`, `records`, `createdAt`,
  `prevLineSha256`. Modificar o borrar una línea rompe la cadena.
- **Verificación (M6).** Antes de cada volcado y bajo demanda. Recalcula todos
  los hashes y la cadena. Un fallo detiene el volcado y no borra nada.
- **Borrados registrados.** `M7` añade una línea `deleted` con `file`,
  `sha256` previo y motivo (`retention_90d`). Así se prueba qué se borró y
  cuándo sin conservar su contenido.
- **Límite.** El manifiesto está en el mismo host. Protege contra alteraciones
  accidentales y contra modificaciones sin acceso root. Un root que reescriba
  el manifiesto completo no queda detectado. Para ese caso hace falta una copia
  externa del último `sha256` de la cadena (D2).

## 7. Permisos de acceso

| Recurso | Propietario y modo | Quién accede |
|---|---|---|
| Spool (RAM) | usuario de despliegue, `0700` | `M5` y el contenedor one-shot (solo escritura) |
| `DS_LOG_DUMP_DIR` | usuario de despliegue, `0700`; ficheros `0600` | usuario de despliegue y root |
| `DS_LOG_DUMP_STATE_DIR` | usuario de despliegue, `0700`; watermark, manifiesto y holds `0600` | usuario de despliegue y root |
| Certificado público | usuario de despliegue, `0400` | `M5` |
| Clave privada | fuera del VPS | desarrollador |
| Contenedor one-shot | sin red, sin socket, sin secretos, `read-only`, `cap-drop ALL`, usuario no root si la imagen lo permite | solo escribe en el spool |

Acceso decidido (D3, 2026-12-24): solo root y el usuario de despliegue del VPS.
Los directorios de volcado y de estado pertenecen al usuario de despliegue con
modo `0700`; los ficheros de datos y de estado `0600`; el certificado público
`0400`. Root accede por sus privilegios. La clave privada no está en el VPS.
Cada descifrado debe dejar una línea en un registro de accesos fuera del volcado
(fecha, operador, ficheros, motivo). Ver §13, D8.

## 8. Rotación y borrado a 90 días

Regla exacta: un fichero del día UTC `D` se borra cuando `ahora >= D + 30 días`
a las 00:00:00 UTC, salvo que lo proteja un legal hold activo.
Las evidencias de auditoría que se separen en el futuro pueden conservarse hasta
90 días en un nivel propio (§17.2, P-g). En la versión 1 todo lo volcado se
trata como log con 30 días, que es el plazo más corto y el que se aplica por
defecto.

Motivo: el fichero contiene eventos entre `D 00:00` y `D 23:59:59`. Con esta
regla ningún evento se conserva más de 30 días desde su marca temporal. Algunos
eventos del final del día se borran hasta 24 horas antes.

Ejecución:
- `M7` se ejecuta **también en cada despliegue**, después de `M5`.
- Con la decisión D4 se programa además una ejecución diaria en el host mediante
  un temporizador systemd (no en el contenedor de scheduler, que no debe montar el
  directorio de volcados). Las unidades viven en el repositorio, en
  `deploy/systemd/`; su instalación en el VPS es una operación aparte.
- Orden en cada ejecución (despliegue o temporizador): `M6` → `M5` → `M7`. Si
  cualquiera falla, las siguientes no se ejecutan.
- Un fallo de `M7` detiene el despliegue antes de recrear contenedores, igual que
  un fallo de `M5` (decisión D5). Se avisa con código de salida distinto de cero.

## 9. Legal hold

- Fichero `holds.tsv` en `DS_LOG_DUMP_STATE_DIR`: `holdId`, `caseRef`
  (identificador interno no personal), `services`, `fromUtcDate`, `toUtcDate`,
  `reason` (categoría cerrada), `placedAt`, `placedBy`, `reviewDate`,
  `liftedAt`.
- Efecto: `M7` no borra ficheros cuyo día esté en el rango y cuyo servicio
  coincida, mientras `liftedAt` esté vacío.
- Límites: el rango de días y los servicios limitan el hold al caso. No se
  permite hold sin `reviewDate`. No se reutiliza un `holdId`.
- Quién puede colocar un hold, la duración máxima y el procedimiento de
  levantamiento son decisión D8.

## 10. Separación de logs operativos y evidencias

| | Operativos | Evidencias (este volcado) |
|---|---|---|
| Finalidad | diagnóstico en vivo | auditoría, seguridad, reclamaciones |
| Contenido | todo lo que escriban los contenedores | solo la allowlist de §2.1 y campos de §4 |
| Dónde | `json-file` de Docker | `DS_LOG_DUMP_DIR`, cifrado |
| Retención | la que fije H2 | 90 días, con holds documentados |
| Acceso | operador con acceso Docker | root y quien decida D3 |
| Clave | ninguna | `DS_LOG_DUMP_KEY_FILE` (distinta de cualquier secreto de la aplicación) |

Ningún script de evidencias lee `/var/lib/docker` directamente. Solo usa
`docker compose logs`, para que la lista de servicios sea la única fuente.

## 11. Política de privacidad

### 11.1 Texto aprobado para los logs

Texto de dictamen #25 §1 (bloque «Texto aprobado para logs»), que se publicará
literal en el apartado de logs de la política:

> DesarrolloSeguro puede tratar datos técnicos generados durante los análisis, como direcciones IP, fecha y hora, agente de usuario, dominio examinado, resultados de conexión, eventos de seguridad y referencias de evidencia. Estos datos se utilizan para ejecutar, reproducir, proteger y documentar los análisis, atender reclamaciones y defender posibles responsabilidades. Los registros de acceso en bruto se conservan durante un plazo limitado y, con carácter general, se eliminan a los 30 días. Las evidencias de auditoría pueden conservarse hasta 90 días, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Cuando sea posible, los datos se agregan, truncan o enmascaran.

### 11.2 Qué cambia en el archivo de la política

El archivo es `agentic-guidelines/desarrollo-seguro/legal-privacy-notice-and-policy.md`,
que contiene la especificación de la política pública. Cambios:

- **Punto 1 «Visita y uso del portal».** Hoy dice que el access log de nginx
  «permanecen hasta su borrado manual» y que «no existe un plazo automático».
  Eso sigue siendo cierto mientras H1 no esté resuelto, pero **no puede publicarse
  con el texto aprobado**, que afirma un plazo de 30 días para los registros en
  bruto. El texto aprobado **no se publica** hasta cerrar D6.
- **Nuevo párrafo sobre evidencias.** Se añade el texto aprobado de §11.1 al
  apartado de logs. Sustituye al punto 1 en lo relativo a logs.
- **Discrepancia a revisar por el abogado.** El texto menciona «direcciones IP»
  y «agente de usuario». El volcado de §2.1 no conserva IP de visitantes ni
  agentes de usuario. El texto describe categorías de datos, no el contenido
  exacto del volcado, pero la discrepancia debe registrarse en el dictamen. No
  se modifica el literal sin el abogado.
- No prometer anonimización absoluta. El texto ya dice «cuando sea posible».

### 11.3 Redacción aplicada: fórmula alternativa del dictamen 29 (lote 2, E)

**Decidido por el abogado (dictamen 29), sustituye a la frase de 30 días aplicada en P3.** La condición E.3 no se
cumple (§19), así que la política usa la fórmula alternativa literal del dictamen y no el texto E.2. Queda así en
`desarrollo-seguro/politica-de-privacidad.html`, con prueba en `scripts/test-public-site-pages.mjs` y
`scripts/log-retention.spec.mjs`:

> Los registros técnicos se conservan durante los plazos definidos en la configuración de cada componente y se revisan para limitar su conservación a lo necesario para la seguridad, la operación y la reproducción de los análisis.

Historial: la propuesta de P4 y el texto de P3 con «a los 30 días» quedan sin efecto por el dictamen 29 (norma 32).
Justificación original de la propuesta P4, para el historial:



La frase aprobada («Estos registros se eliminan, como regla general, a los 30 días…»)
no se cumple hoy para el fichero activo de un contenedor ni para `journald`. No se ha
cambiado ni en la política ni en este documento. Si el plazo no puede cumplirse antes
de publicar, esta sería una redacción exacta que describe lo que ocurre:

> Otros componentes técnicos pueden conservar durante un plazo limitado datos de conexión necesarios para la seguridad, la operación y la reproducción de los análisis. Los registros rotados de esos componentes se eliminan, como regla general, a los 30 días. Los registros del fichero activo de cada servicio se eliminan al rotarse el fichero o recrearse el servicio, lo que puede tardar más de 30 días en servicios con poco tráfico. Los registros del sistema del servidor se conservan según la configuración de retención del host. Todo ello, salvo que exista una incidencia, reclamación, investigación o deber legal que justifique una conservación más larga.

**Hace falta volver al abogado.** La frase aprobada afirma un plazo general de 30 días
y es texto publicable. Cambiarla, aunque sea para describir mejor la realidad, es una
decisión jurídica (norma 32), no técnica. El texto anterior no se aplica sin su
dictamen. Hasta entonces, la política publicada en el paquete P3 (commit 69e88ee2) no
debe desplegarse.

## 12. Criterios de aceptación

1. `M2`: la tabla de pruebas de §4 pasa. Ningún valor de la lista de material
   prohibido sale en la salida.
2. `M3`: una línea de las 23:59:59.999Z va al fichero de ese día; la de
   00:00:00.000Z va al siguiente.
3. `M5`, con `docker` simulado en el `PATH` de la prueba: primera ejecución crea
   ficheros cifrados y manifiesto; segunda ejecución con la misma entrada no
   duplica registros ni cambia el watermark; con entrada nueva añade solo lo
   nuevo.
4. Descifrado con `openssl` y comprobación de SHA-256 de cada fichero, en
   ambas opciones (A y B).
5. `M5` no escribe texto en claro fuera del spool, y ningún fichero plano queda
   en `DS_LOG_DUMP_DIR` ni en `DS_LOG_DUMP_STATE_DIR` después de una ejecución.
6. Un fallo en cualquier paso (docker, contenedor, cifrado, escritura del
   manifiesto) no actualiza el watermark ni borra ficheros, y devuelve un código
   de salida distinto de cero.
7. `M6`: manipular un byte de un fichero, borrar una línea del manifiesto o
   reordenarlas se detecta.
8. `M7` con reloj fijado: un fichero de `D` sobrevive en `D + 30 días - 1 s` y se
   borra en `D + 30 días`. Un hold activo lo protege. Un hold levantado no lo
   protege.
9. Ninguna salida de los scripts (contadores, deploy log) contiene líneas,
   hostnames ni nombres de servicio fuera de la lista.
10. La política aprobada no se publica hasta cerrar D6 y D1.

### 12.1 Pruebas

Tres niveles, cada uno independiente:

- **Módulos** (`M1`–`M4`, `M7` como funciones puras): tests unitarios en el
  mismo patrón que `scripts/*.spec.mjs`. Sin Docker ni `openssl`.
- **Contratos de shell** (`M5`, `M6`, `M7`): tests con directorios temporales
  y `docker` simulado en el `PATH`, con los mismos datos sintéticos que los
  fixtures de `M2`. Se usa `openssl` real.
- **Recorrido de despliegue en simulacro**: proyecto Compose efímero con nombre
  `ds-logdump-sim-<runId>`, servicios sintéticos que emiten líneas de la
  allowlist y de las no permitidas, etiquetas `com.desarrolloseguro.ephemeral=<runId>`,
  spool en `tmpfs` de prueba, clave de prueba generada para la ejecución.
  Recorrido: `M6` → `M5` → `M7` → segunda ejecución de `M5` → descifrado y
  verificación. Al terminar, `docker rm --force --volumes` y borrado de redes e
  imágenes de prueba, identificados por su etiqueta. No se toca producción ni
  el proyecto `desarrollo-seguro`.
- No se ejecuta el despliegue real hasta cerrar las decisiones D1 a D5.

## 13. Decisiones del desarrollador (cerradas el 2026-12-24)

Ninguna de estas decisiones se ha inventado. Cada una tiene opciones y una
recomendación. La implementación no puede empezar en su parte sin respuesta.

**D1. Clave de cifrado** (bloquea §5 y la publicación de la política).

> **Decidido por el desarrollador (2026-12-24): opción B**, asimétrica con `openssl cms`. Clave privada fuera del VPS; en el servidor solo la pública. El VPS no puede descifrar; el descifrado es manual en el equipo del desarrollador (`doc/`).
- Opción A: simétrica (§5.1). Simple, sin dependencias. Protege copias sin clave,
  no protege de root en el VPS.
- Opción B: asimétrica con clave privada fuera del VPS (§5.2). Protege de root
  en el VPS. Exige custodiar la clave privada.
- Recomendación: **B**, porque la clave privada no vive en el mismo host que las
  evidencias. Si no se puede custodiar la clave privada fuera del VPS, **A**.

**D2. Destino físico** (bloquea la implementación de `M5`).

> **Decidido por el desarrollador (2026-12-24): opción a**, mismo disco del VPS, directorio propio (`DS_LOG_DUMP_DIR`). Se acepta H6. La copia externa (opción c) no entra en la versión 1.
- Opción a: mismo disco del VPS, directorio dedicado. Sin coste; un fallo del
  disco pierde evidencias.
- Opción b: volumen o disco separado. Mejor aislamiento; hay que aprovisionarlo
  fuera del repositorio.
- Opción c: copia externa cifrada del último hash del manifiesto y, si se
  decide, de los ficheros. Implica una transferencia que el abogado debe revisar.
- Recomendación: **a** para la primera versión, con **c** limitado al hash del
  manifiesto (sin datos), que no requiere revisión de transferencia de datos.

**D3. Quién accede** (bloquea §7).

> **Decidido por el desarrollador (2026-12-24): solo root y usuario de despliegue**, con `0700` en directorios y `0600` en ficheros de datos y estado (§7).
- Opción a: solo root del VPS y el desarrollador.
- Opción b: además un segundo operador con rol delegado.
- Recomendación: **a**. Cualquier ampliación requiere una nueva decisión.

**D4. Rotación programada** (bloquea la garantía de 90 días entre despliegues).

> **Decidido por el desarrollador (2026-12-24): opción b**, temporizador diario del host (systemd). Unidades en `deploy/systemd/` del repositorio. La instalación en el VPS no forma parte de este lote.
- Opción a: solo en despliegue. Riesgo: sin despliegues no se borra nada.
- Opción b: además un temporizador diario del host (systemd o cron), fuera del
  repositorio, que ejecuta `M7`.
- Recomendación: **b**.

**D5. Política ante fallo del volcado** (bloquea `deploy-development-security-analysis.sh`).

> **Decidido por el desarrollador (2026-12-24): opción a, fail-closed.** Si el volcado falla se avisa, no se borra nada y el despliegue se detiene antes de recrear contenedores.
- Opción a: fail-closed. El despliegue se detiene antes de recrear contenedores
  y se exige intervención.
- Opción b: fail-open. Se continúa y se registra la incidencia. Las líneas de
  los contenedores que se recreen se pierden.
- Recomendación: **a**. Es la única opción que no pierde evidencias por un
  despliegue. Su coste es un despliegue bloqueado hasta resolver el fallo.

**D6. Log de acceso de nginx y registros de acceso en bruto** (bloquea la

> **Decidido por el desarrollador (2026-12-24): opción a**, `access_log off` en nginx. Adicional: `jobId` truncado a 8 caracteres hexadecimales. El texto de la política sigue sin modificarse hasta la Consulta 26.4 (§11).
publicación de la política; ver H1).
- Opción a: desactivar `access_log` en nginx (`access_log off`). No quedan
  registros en bruto. El texto aprobado debe revisarse, porque dice que se
  conservan 30 días. Lo decide el abogado.
- Opción b: mantener el log con `log_format` sin query, IP truncada y sin
  cabeceras, y un límite de 30 días. Requiere un control de rotación por tiempo
  que hoy no existe.
- Opción c: no tocar nginx y publicar el texto con la limitación. No es
  defendible: el texto afirma un plazo que no se cumple.
- Recomendación: **a**, con consulta al abogado para ajustar el texto. Es la
  única opción que cumple sin construir un control nuevo.
- Adicional: el identificador de trabajo `jobId`. Opción 8 caracteres (propuesta
  de §4) o completo (mejor trazabilidad, contra la regla de identificadores
  completos). Recomendación: **8 caracteres**. La reproducción se apoya en el
  registro de la base de datos, con su propio plazo.

**D7. Evidencias de la base de datos** (no bloquea la primera versión).

> **Decidido por el desarrollador (2026-12-24): opción a.** Evidencias de base de datos fuera de la versión 1.
- Opción a: no incluir. Las evidencias quedan en su tabla con su retención.
- Opción b: exportar `ds_public_audit_evidence_retention_events` cada despliegue
  con un rol de solo lectura nuevo. Requiere un nuevo secreto y una migración de rol.
- Recomendación: **a** en la primera versión; **b** cuando se decida si la
  reproducción de análisis lo necesita.

**D8. Legal hold** (bloquea §9).

> **Decidido por el desarrollador (2026-12-24): solo el desarrollador** coloca y levanta un legal hold. Revisión a 90 días desde `placedAt` (`reviewDate`). Cada colocación y levantamiento queda registrado con fecha y persona. Registro de accesos a descifrados en `DS_LOG_DUMP_STATE_DIR`, fuera del volcado. **Pendiente**: el abogado no ha fijado duración máxima.
- Quién puede colocarlo y levantarlo (solo el desarrollador en la primera versión).
- Duración máxima sin revisión. Recomendación: revisión cada 90 días. El
  abogado no ha fijado duración máxima; hay que consultarlo.
- Forma del registro de accesos a descifrados (§7).

**D9. Retención de logs operativos** (riesgo H2, no bloquea el volcado).

> **Decidido por el desarrollador (2026-12-24): opción a**, `json-file` con `max-size: 50m` y `max-file: 5` en los servicios de `compose.production.yaml` (P3). Limita tamaño, no tiempo: el riesgo H2 se mantiene documentado.
- Opción a: `max-size` y `max-file` en el driver `json-file` de los servicios
  del proyecto. Limita tamaño, no tiempo.
- Opción b: driver `journald` con `MaxRetentionSec`. Afecta a todo el journal
  del host, incluidas otras aplicaciones del VPS, y no se permite sin revisión.
- Recomendación: **a**, con el riesgo documentado. Ningún log operativo se
  presenta como evidencia.

## 14. Riesgos y huecos

**H1. Logs en bruto de nginx sin control de tiempo (crítico).** El servicio web
envía `access_log` a stdout. Docker lo guarda en `json-file` sin límite de
tamaño ni de tiempo. La configuración del despliegue no tiene `logging`. El
dictamen exige 30 días para estos registros. Hoy no se cumple, con
independencia del volcado. Ver D6.
**Estado (P3, 2026-12-24):** resuelto en el repositorio. `access_log off` en
`docker/nginx-development-security.conf`; `error_log` sigue en stderr. Sin registros
en bruto de acceso, no hay nada que conservar a 30 días. Pendiente de despliegue.

**H2. Logs operativos en `json-file` sin límite de tiempo (alto).** Docker conserva
los logs de cada contenedor hasta que se recrea o se borra. El volcado no los
elimina: solo copia lo permitido. **Estado (P3, 2026-12-24):** D9 aplicado en
`compose.production.yaml` (`max-size` 50m, `max-file` 5, anclaje `ds-json-logging`
en los 10 servicios con imagen). Limita tamaño, no tiempo. La purga por antigüedad
(§18) cubre solo ficheros rotados; el fichero actual de un contenedor vivo puede
superar 30 días (riesgo residual, ver §18 y P-j).

**H3. Pérdida de logs si un `up` recrea un contenedor antes del volcado (alto).**
Mitigado por el orden de §3.1. Si alguien ejecuta `docker compose up` a mano
fuera del script, la pérdida es posible. Hay que documentarlo en
`doc/production.md` cuando se implemente.

**H4. Contenedores efímeros del runtime sin captura.** Los logs de executor,
broker y navegador se pierden al borrar el contenedor. El worker registra el
resultado (`scan_job_*`), pero no el detalle interno. Es un límite de
reproducibilidad a aceptar explícitamente o a resolver con un resumen emitido
por el coordinador (decisión propia, no incluida aquí).

**H5. Ausencia de logs de PostgreSQL.** Fuera del alcance. Si un fallo de base
de datos se investiga, no hay trazas en el volcado.

**H6. Solo un VPS.** Si el disco falla, se pierden las evidencias (D2).

**H7. Discrepancia IP y agente de usuario.** Ver §11.2. El abogado debe
confirmarla.

**H8. Root del VPS puede leer todo con la opción A.** Ver §5.1 y D1.

**H9. El manifiesto no se protege contra reescritura completa por root.** Ver
§6 y D2.

**H10. Identificadores y dominios.** `hostname` se conserva como dominio
examinado, como permite el abogado. `jobId` truncado no permite por sí solo
enlazar con el registro completo. Eso es intencionado (D6).

**H11. Dependencias.** No se añade ninguna dependencia de npm ni de sistema. El
host ya tiene `docker`, `openssl`, `install` y `sha256sum` (o `shasum`, a
verificar en el VPS). Si `node` no está en el host, `M4` corre dentro de la
imagen de la API. Si `openssl` no está en la imagen de la API, no hace falta:
el cifrado ocurre en el host.

**H12. Imagen de la API.** `M4` añade código a la imagen de la API, que no lo
ejecuta. Aumenta un poco la superficie de la imagen. Alternativa: imagen propia
de solo tratamiento. Decisión menor de implementación; se recomienda la imagen
de la API para no añadir una imagen nueva.
**Estado (P4, 2026-12-24):** la etapa `development-security-production` del
`Dockerfile` copia solo los cuatro módulos ESM de M4 (`allowlist`, `partition`,
`redact-line`, `redact-cli`) a `/workspace/scripts/log-dump/`; no entran los scripts
de shell. Comprobado: la capa, con la misma línea `COPY`, sobre la imagen local de la
API, se construye sin red y M4 corre dentro con `rc 0`. **No se ha construido la
etapa real**: su primer paso (`apk upgrade`) y el `pnpm install` necesitan red, y no
se ha abierto red para ello. Pendiente de construir en un entorno con red.

## 15. Plan de implementación propuesto (tareas pequeñas)

Decisiones D1 a D9 cerradas el 2026-12-24 (§13). Los pasos 1 y 2 quedan resueltos
por esas decisiones. El texto de la política sigue pendiente de la Consulta 26.4
(§11, §17). Lotes: P1 (pasos 1 y 2, especificación), P2 (pasos 3 a 9, en local),
P3 (límites de logs en Compose y nginx, D6 y D9).

1. Aplicar D6 (`access_log off` en nginx) y D9 (límites `json-file`): P3.
2. Especificación de cada parte con D1, D2, D3 y D5 cerradas: este documento (P1).
3. Implementar `M1` y `M2` con sus tests.
4. Implementar `M3` y `M4`, con tests unitarios.
5. Implementar `M6` y el formato del manifiesto, con tests de manipulación.
6. Implementar `M5` con tests de shell y `docker` simulado.
7. Implementar `M7` y los holds, con reloj fijado.
8. Integrar en `deploy-development-security-analysis.sh` (fail-closed según D5) y
   documentar en `doc/production.md`.
9. Simulacro de despliegue de §12.1.
10. Actualizar la política (§11.2) solo cuando 1 a 9 estén validados.

## 16. Trazabilidad con el dictamen

| Regla del abogado | Dónde se cumple en esta especificación |
|---|---|
| 90 días para evidencias | §8 |
| Metadatos agregados o anonimizados hasta 90 días | §2, §4 (campos mínimos), §8 |
| Legal hold documentado y limitado | §9, D8 |
| Finalidad documentada | §1 |
| Plazo máximo | §8 |
| Acceso restringido | §7 |
| Cifrado | §5, D1 |
| Integridad por hash | §6 |
| Separación operativos/evidencias | §10 |
| Eliminación automática | §8, D4 |
| Exclusión de secretos y datos innecesarios | §2.2, §4 |
| Sin ilimitado en el tiempo | §8, H1, H2, D9 |
| No prometer anonimización absoluta | §11.2 |
| Nginx 30 días | H1, D6 (no incluido en el volcado por decisión del desarrollador) |

## 17. Plazos, fuentes y pendientes

### 17.1 Plazos y su fuente

| Plazo | Valor en esta especificación | Fuente |
|---|---|---|
| Logs volcados (regla general) | 30 días desde el día UTC, salvo legal hold | Actualización del coordinador, transmitiendo dictamen 26-28 (**no incorporado al repositorio**). |
| Evidencias de auditoría separadas | hasta 90 días, en nivel propio | Dictamen 25 §1 y dictamen 26-28 (**no incorporados al repositorio**). En v1 no hay nivel separado (§17.2, P-g). |
| Registros de acceso en bruto de nginx | no aplica: `access_log off` (D6) | Dictamen 25 §1 cita 30 días. Al estar apagado no hay registros que conservar. |
| Régimen provisional sin dictamen | sin plazo propio | Dictamen 24 §5 (`legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`): la ausencia de dictamen no autoriza conservar indefinidamente. |

No se fija ningún plazo sin fuente. Los dictámenes 25 y 26-28 deben incorporarse a
`agentic-guidelines/` antes de publicar la política.

### 17.2 Pendientes abiertos

- **P-a. Texto de la política (§11).** No se publica ni se modifica en estos lotes.
  Depende de la **Consulta 26.4**.
- **P-b. Dictamen 25 y 26-28 en el repositorio.** Falta incorporarlos a `agentic-guidelines/`.
- **P-c. Discrepancia IP y agente de usuario (H7, §11.2).** Lo decide el abogado.
- **P-d. Duración máxima de los legal holds (D8).** El abogado no la ha fijado.
- **P-e. Instalación del temporizador y del `tmpfs` en el VPS (D4, §3.4).** Operación
  del desarrollador fuera de este repositorio.
- **P-f. Logs de contenedores efímeros (H4) y de PostgreSQL (H5).** Fuera de la versión 1.
- **P-g. Nivel de 90 días para evidencias de auditoría.** Hay que clasificar qué
  eventos de la allowlist son evidencia. Hasta entonces, todo se trata a 30 días.
- **P-h. Cumplimiento de la frase de 30 días con la realidad del host.** La
  rotación `json-file` es por tamaño, no por edad; `error_log` de nginx, journald
  y otros componentes también pueden superar 30 días. Ver el informe de P3.

## 18. Purga por antigüedad de los logs json-file (decisión del desarrollador, 2026-12-24)

Complementa el volcado: el `json-file` de cada contenedor no tiene límite de tiempo
(H2). Script `scripts/log-dump/purge-json-logs.sh`, cuarta etapa de `run.sh`.

- **Regla.** Una entrada se elimina solo si su marca `time` es anterior a
  `min(ahora - 30 días, watermark del volcado)`. Nunca se purga lo que no consta volcado.
- **Fail-closed.** Sin watermark no se purga. Un legal hold activo (`liftedAt` = `-`)
  suspende la purga entera. Si el filtrado falla, no se toca el fichero.
- **Alcance.** Solo ficheros rotados `<id>-json.log.N` (N ≥ 1). El fichero actual
  `<id>-json.log` no se modifica, porque dockerd lo tiene abierto mientras el
  contenedor vive.
- **Escritura.** Filtrado a un temporal leyendo y reescribiendo por un único
  descriptor abierto sobre el inodo (conserva propietario y modo). Nunca se
  reescribe por nombre, porque dockerd puede rotar entre la lectura y la escritura
  (P4). No cambia el nombre del fichero ni renombra. El temporal lleva el PID
  (`<fichero>.purge-tmp.<pid>`) y solo se consideran rotados los sufijos numéricos:
  un temporal huérfano de una purga interrumpida no se toca, porque puede ser la
  única copia filtrada de un rotado. Los huérfanos se acumulan y se revisan a mano.
- **Riesgo J1 (demostrado en P4 con contenedores propios).** Reescribir por
  nombre un fichero rotado mientras dockerd rota el directorio perdía datos: en
  la prueba concurrente se perdieron 185 de 23 000 líneas en disco y se
  sobrescribió un fichero ajeno (informes/P4.md). La purga ahora lee y reescribe
  por un único descriptor sobre el mismo inodo. Con ese arreglo, 3 pasadas de 15
  purgas concurrentes con 20 000 escrituras y 124 rotaciones terminaron con 0
  líneas perdidas, y `docker logs` devuelve todas. Límites que siguen: el fichero
  actual no se purga; y una línea que no sea JSON válido hace que `docker logs`
  deje de leer el resto de ese fichero (la purga la conserva, sin borrarla).
- **Qué no cubre (riesgo residual, a declarar).** Las entradas del fichero actual
  de un contenedor vivo pueden superar 30 días hasta que el contenedor se recree
  o el fichero rote. Lo mismo aplica al `error_log` de nginx (su salida es
  `/dev/stderr`), a journald y a cualquier otro componente que no use esta purga.
  Ver el informe de lote 2.
- **Cobertura medida (P4, 2026-12-24).** En la prueba con contenedores propios, el
  fichero activo con una entrada de 2026-09-01 conservó esa entrada tras la purga
  (`CURRENT_OLD_MARK=1`). La purga alcanza los ficheros rotados de cualquier
  contenedor, también nginx (prueba `scripts/log-dump-purge.spec.mjs`). Lo que no
  cubre: el fichero activo, `journald` y el `error_log` de nginx mientras siga en
  el fichero activo. Así, la frase de 30 días no se puede publicar sin una de estas
  dos cosas: rotación por tiempo del fichero activo, o una redacción que lo diga.
  Ver §11.3.
- **Pruebas.** `scripts/log-dump-purge.spec.mjs`, con fixtures temporales. No se
  ejecuta contra `/var/lib/docker` de ningún equipo; las pruebas con contenedores
  propios están en `informes/P4.md`.

### 18.1 Pendientes añadidos

- **P-i (cerrado en P4).** Reescritura de ficheros rotados demostrada con un
  contenedor efímero propio (`ds-purge-test-*`, etiqueta `com.desarrolloseguro.ephemeral=P4`,
  borrado por nombre). Resultado y cifras en informes/P4.md. Pendiente: repetir en
  el VPS solo con autorización expresa.
- **P-j.** Medir si las entradas del fichero actual superan 30 días con la rotación
  real de `max-size: 50m` y `max-file: 5` (D9).

## 19. Retención de 30 días: condiciones E.3 y decisión (dictamen 29, lote 2 E)

El abogado (dictamen 29) fija el texto E.2 («Otros componentes técnicos pueden conservar…» con eliminación o anonimización
«como regla general dentro de los 30 días») **solo si** se garantizan las cinco condiciones E.3. Si alguna falla, se usa
la fórmula alternativa literal de §11.3. Esta sección registra la comprobación. Norma 32: el dictamen sustituye a la
decisión previa de publicar «30 días» para todos los componentes («decidido por el abogado, sustituye a la decisión previa»).

| Condición E.3 | Estado | Prueba o motivo |
|---|---|---|
| 1. Rotación forzada periódica de ficheros activos (también con poco tráfico) | **No garantizada** | dockerd rota `json-file` solo por tamaño y no hay orden de rotación externa. Truncar el fichero activo sin parar el contenedor pierde las líneas escritas durante la copia (la misma clase de defecto que P4). Parar contenedores de producción para rotar no lo decide este lote. No implementada. |
| 2. Límite máximo real de 30 días (periodo de rotación + plazo de purga + retraso del timer ≤ 30 d) | **No garantizada** | Sin la condición 1 el periodo de rotación del activo es indefinido. Purga y timer diarios (1 d) no bastan. |
| 3. Configuración conocida de journald | **No garantizada** | La configuración del journal del host no se conoce y no se toca (instrucción del lote). La plantilla `deploy/journald/development-security-journald.conf` (MaxRetentionSec=21d, MaxFileSec=1d, SystemMaxUse=1G; 21+1 ≤ 30) no está aplicada en ningún equipo. |
| 4. Exclusión de logs heredados o de terceros no controlados | **No garantizada** | El `journald` del host es compartido con otros servicios del VPS. La purga cubre los `json-file` de todos los contenedores de `/var/lib/docker/containers`, incluidos los que no son de `compose.production.yaml`. |
| 5. Eliminación o anonimización verificable | **No garantizada** | Lo rotado se purga y se verifica (P4, `log-dump-purge.spec.mjs`). Las líneas sin marca temporal se conservan siempre, y `docker logs` deja de leer el resto de un fichero con una línea inválida (P4). |

Consecuencias:
- **`error_log` de nginx** (stderr, es decir `json-file` del contenedor web): sin límite de edad del fichero activo. Mismo fallo que la condición 1.
- **Política publicada:** se usa la fórmula alternativa de §11.3 (dictamen 29), no E.2.
- **Comprobación `scripts/log-dump/check-retention.sh`:** falla (código 1) si cualquier línea de `<id>-json.log*` tiene más de 30 días o no tiene marca temporal reconocible. Es la guarda de lo anterior: fallaría en cuanto haya un fichero activo viejo, que es justo el caso no garantizado. Se enganchó a `run.sh` como etapa `check`, después de `purge`, así que el timer del host fallaría en vez de callar. Desde el lote 2 (E2, §20) el despliegue también la ejecuta, precedida de la recreación por antigüedad: ya no se trata como condición que no se pueda cumplir, sino como un paso que la cumple o detiene el despliegue.
- **Simulación** (`out/E-sim.log`): contenedor propio `ds-purge-test-E-target` (etiqueta `com.desarrolloseguro.ephemeral=E`), con copia de sus ficheros en staging. S1 entradas de hoy: rc 0. S2 entrada de 2026-09-01 en el activo: rc 1, `old=1`. S3 línea sin JSON en un rotado: rc 1, `unknown=1`. Contenedor y staging borrados.
- **Pendiente para el desarrollador:** un mecanismo de rotación forzada sin pérdida (p. ej. recrear contenedores en ventana de mantenimiento, o un driver de logs distinto), la configuración de journald del host incluyendo a los servicios de terceros, y `error_log` de nginx en un fichero con rotación por edad (cambio de volumen en Compose). Si uno de ellos se resuelve, se puede volver a E.2 con su prueba.

## 20. Cobertura de las condiciones E.3 en el repositorio (lote 2, E2)

**Decisión.** Las cinco condiciones E.3 quedan **cubiertas por código y pruebas** en el repositorio, salvo lo que
requiere aplicación en el VPS. La política publicada **sigue con la fórmula alternativa de §11.3** y **no** usa el texto
E.2. Motivo: E.2 solo se usa si las cinco están cubiertas y aplicadas. Hoy falta la aplicación real (ver la tabla).

| # | Condición E.3 | Cubierta en el repositorio (código + prueba) | Qué falta para garantizarla en producción |
|---|---|---|---|
| 1 | Rotación forzada periódica del fichero activo, también con poco tráfico | Sí. `scripts/log-dump/recreate-cycle.sh full`: periodo 7 días, ventana 03:00–04:00 UTC (temporizador diario, reintento al día siguiente si falla), orden fijo, puerta de volcado, comprobación de salud y reversión. Pruebas en `scripts/log-retention-e2.spec.mjs`; simulación S1–S4 con contenedores propios | Instalar el temporizador del host (`deploy/systemd/development-security-log-recreate.*`) y decidir la primera ejecución |
| 2 | Límite real de 30 días (rotación + purga + retraso ≤ 30 d) | Sí. Peor caso: 7 días de periodo + 1 día de reintento + purga diaria ≈ 9 días. Lo que se salga se detecta: `check-retention` falla (código 6 o 4 en el despliegue) | Depende de la condición 1 en el VPS |
| 3 | Configuración conocida de journald | Parcial. Plantilla `deploy/journald/development-security-journald.conf` (21 d + 1 d = 22 d ≤ 30 d) validada por `deploy/journald/apply-journald.sh --validate`; el aplicador exige `DS_JOURNALD_CONFIRM=APLICAR-JOURNALD-VPS`. No forma parte de la puerta de despliegue: no podría pasar hasta aplicarla | **Aplicarla en el VPS** (decisión del desarrollador). El journal es compartido con otros servicios del VPS |
| 4 | Exclusión de logs heredados o de terceros no controlados | Sí en json-file. Conjunto controlado = contenedores con la etiqueta `com.docker.compose.project` del proyecto. Los demás no se leen, no se purgan y no cuentan (`excluded=N` en la comprobación). Solo ficheros de nginx en `DS_LOG_NGINX_ERROR_DIR` | El journal del host no se puede excluir por contenedor: lo decide el desarrollador junto con la condición 3. La política tendría que describir a qué componentes se aplica |
| 5 | Eliminación verificable y comprobación sin bloqueos irresolubles | Sí. `check-retention` (fail-closed, sin marca temporal = fallo) se ejecuta al final de `recreate-cycle.sh` y del despliegue. Un fallo se resuelve recreando: `docker rm` elimina la carpeta de logs del contenedor. Los parados del proyecto con logs viejos se retiran | Primer despliegue (ver abajo) |

**error_log de nginx** (condiciones 3 y 4): el servicio web escribe `error_log /var/log/nginx-ds/error.log` en la carpeta
`DS_LOG_NGINX_ERROR_DIR` del host (root 0750; contiene IP de cliente). Antes de recrear el servicio web, `error.log` se
archiva como `error.log.<AAAAMMDDTHHMMSSZ>`, y se borran por nombre los archivos de más de 30 días. La comprobación lee sus
fechas.

### 20.1 Ciclo de recreación (`recreate-cycle.sh`)

- **Modo `full`** (temporizador): solo en la ventana `DS_LOG_RECREATE_WINDOW_UTC_HOURS` (fuera, sale con 4). Solo si
  pasaron 7 días desde el último ciclo correcto (`recreate.tsv`). Recrea todos los servicios de
  `DS_LOG_RECREATE_SERVICES`, en orden.
- **Modo `over-age`** (despliegue): recrea los servicios con líneas de más de 30 días o sin fecha. Si uno se recrea, se
  recrean también los posteriores de la lista (dependencias: el auditor antes que el worker, que usa su socket).
- **Orden recomendado (sin la base de datos):** `development-security-runtime-coordinator`,
  `development-security-processor-auditor`, `development-security-worker`, `development-security-api`,
  `development-security-retention-scheduler`, `development-security-certification-scheduler`, `development-security-web`.
- **La base de datos no se recrea ni se reinicia (decisión del desarrollador, E2).** Si aparece en
  `DS_LOG_RECREATE_SERVICES`, el ciclo sale con 2 (`database_never_recreated`) antes de cualquier efecto. Si su json-file
  tiene líneas de más de 30 días o sin fecha, el ciclo sale con 8 (`database_over_age`) sin recrear ni retirar nada.
- **Orden por servicio (E-1, revisión dotese-sec).** Para cada servicio a recrear: `pre-replace.sh` **para** el servicio,
  pasa la **puerta de volcado** (`DS_LOG_RECREATE_GATE`, verify → dump) con el contenedor ya parado, copia sus holds y solo
  después `compose up --force-recreate`. Así lo escrito justo antes de parar entra en el volcado y nada se escribe sin volcar
  entre el volcado y la sustitución. Si la puerta o una copia fallan, se rearrancan solo los servicios que estaban en marcha
  y no se recrea ni se borra nada. Las retiradas de contenedores ya parados pasan puerta y copia antes de `docker rm`.
  Prueba con dockerd real: `scripts/log-dump/zero-loss-recreate-check.sh` (dos escritores con números continuos durante el
  ciclo): con el código anterior (6e675a29) hubo 127 huecos; con el actual, 0.
- **Puerta fail-closed.** Antes de cualquier efecto, `scripts/log-dump/verify-dump.sh` (verify → dump) debe salir 0. Si
  falla, no se recrea ni se archiva nada (código 3). Legal hold: ya no impide recrear (dictamen 31, §20.6).
- **Salud y reversión.** Tras cada recreación se espera a `healthy` (con healthcheck). Sin healthcheck, `running` solo
  vale si no reinicia durante `DS_LOG_RECREATE_STABLE_S` segundos seguidos (E-5), dentro de
  `DS_LOG_RECREATE_HEALTH_TIMEOUT_S`. Si no, se vuelve a levantar el servicio con la misma configuración e imagen y el ciclo
  se detiene (código 5).
- **Indisponibilidad.** Recrear un servicio lo interrumpe durante segundos o minutos. La base de datos interrumpe a todo
  lo que depende de ella hasta que vuelve. El ciclo lo anuncia en la salida (`aviso=indisponibilidad_temporal`).
- **Códigos:** 0 ok o nada que hacer · 2 uso o configuración · 3 puerta de volcado · 4 fuera de ventana · 5 servicio no
  sano · 6 comprobación posterior · 7 reservado (ya no se usa) · 8 servicio controlado en marcha sin orden de recreación
  o base de datos con líneas viejas · 9 copia protegida de hold no creada o no verificada (no se ha borrado nada).

### 20.2 Primer despliegue

Los contenedores actuales tienen logs de antes de esta versión, de más de 30 días en la mayoría de casos. El despliegue
los encuentra y ejecuta `recreate-cycle.sh over-age`: vuelca (puerta), recrea en cascada desde el primer servicio afectado
y comprueba. Si la base de datos tiene líneas viejas, el despliegue **se detiene** (código 8, `database_over_age`): sin
reiniciarla no hay forma de acotar su json-file, y el desarrollador debe decidir (§20.5). Si la
puerta o una recreación fallan, el despliegue se detiene (código 4) sin borrar nada, y se reintenta en el siguiente. No
hay bloqueo irresoluble: la recreación elimina las líneas viejas, incluidas las que no tienen fecha, y los contenedores
parados del proyecto se retiran. Alternativa: ejecutar `recreate-cycle.sh full` en la ventana antes del despliegue. El
coste es el mismo, pero queda fuera del despliegue.

### 20.3 Variables que el host debe definir

`DS_LOG_NGINX_ERROR_DIR`, `DS_LOG_DUMP_PROJECT` (lo exporta el despliegue; el temporizador no pasa por él),
`DS_LOG_RECREATE_COMPOSE_FILE`, `DS_LOG_RECREATE_GATE` (`scripts/log-dump/verify-dump.sh`), `DS_LOG_RECREATE_SERVICES`,
`DS_LOG_RECREATE_NGINX_SERVICE`, `DS_LOG_RECREATE_HEALTH_TIMEOUT_S`, `DS_LOG_RECREATE_STABLE_S` (estabilidad sin
healthcheck, E-5), `DS_LOG_RECREATE_WINDOW_UTC_HOURS`, `DS_LOG_HOLD_DIR` (copias protegidas, 700) y `DS_LOG_DUMP_CERT_FILE`.
Además de las de §3.4. Sin valores por defecto: si falta una, el script aborta. `DS_LOG_DUMP_TEST_NO_TMPFS` ya no existe:
la comprobación de tmpfs del spool no tiene excepciones (E-4); las pruebas simulan `stat -f` en su PATH.

### 20.4 Lo que no está hecho (decisiones del desarrollador)

1. Instalar el temporizador de recreación y el de volcado en el VPS. Nada de esto se ha instalado ni aplicado.
2. Aplicar la plantilla de journald (`apply-journald.sh --apply` con la confirmación explícita). Decidir cómo afecta a los
   servicios de terceros del mismo journal.
3. **Legal hold (decidido por el abogado, sustituye a la decisión previa del desarrollador).** Dictamen 31, norma 32: el
   hold no bloquea la recreación; los registros del caso se aíslan en copia protegida (§20.6). Ver también la
   pregunta abierta de §20.6.
4. La recreación descarta las líneas del json-file que no están en la lista cerrada del volcado. Es la misma consecuencia
   que tenía la purga después de 30 días; hay que decirlo en la política si se usa E.2.
5. Verificar en el VPS la primera recreación con el volcado real (la simulación usa una puerta de prueba) y la
   configuración de nginx con certificados reales (no disponibles aquí).
6. Si se resuelven 2 y 3, volver a E.2 con su prueba.
7. **E-5, segunda parte (no cerrada):** el json-file de Docker rota por tamaño (`max-size 50m`, `max-file 5`, unos 250 MB).
   Si un contenedor escribe más de eso entre dos volcados, la rotación elimina líneas antes de volcarlas. Cerrarlo exige
   una decisión: subir el límite (cambio de compose, con recreación), volcar más a menudo o alertar al rotar.
8. **E-3 (pregunta para el abogado):** `error.log` de nginx contiene IP de cliente y URI en texto plano en el host
   (root 0750), fuera del volcado cifrado, y `access_log off`. ¿Lo cubre el dictamen 29? ¿Debe pasar por el volcado cifrado
   o minimizarse la IP?
9. **Base de datos (requisito de activación, no hecho).** Su log no puede acotarse por edad sin reinicio (§20.5). La
   decisión de activar `logging_collector` con reinicio planificado sigue abierta.

### 20.6 Legal hold: copia protegida y recreación normal (dictamen 31)

- Con un hold activo, la recreación **no se rechaza**. Antes de recrear o retirar un contenedor, `hold-copy.sh` aísla
  los registros del caso en `DS_LOG_HOLD_DIR/<holdId>/`: CMS cifrado con la clave pública (`DS_LOG_DUMP_CERT_FILE`),
  `copies.tsv` (fecha, contenedor, servicio, sha256, recuento, fichero), y `access.tsv` con cada creación y borrado.
  La carpeta es de modo 700 y la clave privada no está en el host ni en el repositorio.
- **Selección (automática, criterio a confirmar por el abogado):** líneas del json-file de los servicios del hold cuya
  fecha UTC cae en `[fromUtcDate, toUtcDate]`, más las líneas sin fecha reconocible (criterio conservador). Lo demás se
  rota/recrea con normalidad. Un hold sin líneas en el rango no genera copia.
- **Falla cerrada:** si una copia no se cifra, no se verifica su estructura o no se publica, el ciclo sale con 9 antes de
  borrar nada, y el log activo sigue en su sitio. La verificación no descifra (no hay clave privada en el host); prueba
  el descifrado con la clave de prueba en el spec.
- **Al levantar el hold** (`hold.sh lift`) se borran sus copias y se anota `deleted` en `access.tsv`. Si no se pueden
  borrar, el hold sigue activo.
- **Pregunta abierta para el abogado:** (1) ¿es ese el alcance del caso (servicio + rango de fechas, incluidas las
  líneas sin fecha), o hay que acotar por contenido o por contenedor? La selección por contenido no se automatiza aquí.
  (2) ¿Quién puede leer `DS_LOG_HOLD_DIR` y el `access.tsv` y con qué revisión? (3) El purgado ordinario de
  `purge-json-logs.sh` y `rotate.sh` sigue consultando holds como antes: ¿debe seguir suspendido para el resto de
  registros o pasar a ser igual que la recreación?
- Texto literal propuesto por el abogado para la política (no aplicado todavía: la alternativa sigue vigente porque E.3
  no está cubierta por completo, §20.5): «Cuando exista una reclamación, investigación o deber legal de conservación, los
  registros relevantes podrán aislarse en una copia protegida y conservarse durante el tiempo estrictamente necesario. La
  activación de esta excepción no impide la rotación y eliminación ordinarias de los registros activos no relacionados
  con el caso.»

### 20.7 error_log de nginx e IP (dictamen 32, E-3): estado

- Dictamen 32: la IP se trunca **antes** de escribir a disco (IPv4 último octeto a 0; IPv6 /48); fichero cifrado en
  reposo coherente con el volcado; acceso restringido; máximo 30 días; IP completa solo con necesidad documentada.
- **Hecho (lote 2, E2):**
  - Filtro `scripts/log-dump/anonymize-ip.mjs`: IPv4 (último octeto a 0, también con puerto y al final de frase),
    IPv6 a /48 con formato válido, IPv4 mapeada (`::ffff:a.b.c.d`) y fallo cerrado ante un IPv6 no interpretable.
    Pruebas: `scripts/nginx-ip-anonymize.spec.mjs` (14, rojo en el filtro anterior: 5 fallos).
  - Cableado: nginx escribe su `error_log` en el FIFO `error.pipe` (volumen `DS_LOG_NGINX_ERROR_DIR`); el servicio
    `development-security-error-filter` (sin red, `read_only`, `restart: unless-stopped`) lo lee con
    `scripts/log-dump/anonymize-stream.mjs` y escribe `error.log` con permisos 0640. El filtro comprueba el inodo antes
    de cada línea, así que la rotación de `recreate-cycle.sh` (`mv`) no deja líneas en el fichero archivado.
  - Prueba de integración con nginx:1.30 real y el filtro real en contenedores efímeros:
    `scripts/nginx-error-pipe.integration.mjs` (8 pruebas: sin pérdidas, ninguna IP completa en disco ni en
    `docker logs`, permisos, fallo cerrado con el filtro parado, reinicio tras fallo, rotación). Solo cambia la conf de
    prueba en dos líneas: sin CSP y sin proxy al API.
  - **Fallo cerrado (decisión técnica, pendiente de aprobación):** mientras el filtro no lee, nginx no tiene lector y sus
    líneas se **descartan** (EPIPE); nunca se escriben sin filtrar. Las líneas de esa ventana no se recuperan. Un
    bloqueo de nginx (alternativa) no se ha elegido.
- **No hecho:**
  - **Cifrado en reposo del fichero activo:** no se implementa (decisión del abogado; ver pregunta abajo).
  - **Logs de PostgreSQL:** no pasan por el filtro. PostgreSQL puede registrar IP de cliente en mensajes de conexión
    (p. ej. «no pg_hba.conf entry for host»). Antes de publicar cualquier texto sobre IP hay que decidir si cubre
    también la base de datos.
- **Por tanto, el texto de política del dictamen 32 NO se publica:** lo implementado no sostiene todas sus
  afirmaciones (cifrado en reposo del fichero activo; IP en logs de la base de datos).
- Pregunta para el abogado: si el dictamen acepta un cifrado en reposo solo para las copias rotadas (no para el
  fichero activo) mientras la truncación ya está activa, o si exige cifrado continuo; y si la truncación debe cubrir
  también los logs de PostgreSQL.

### 20.8 Vigilancia del json-file y volcado horario (E-5, segunda parte; lote 2, E2)

- **Volcado cada hora:** `deploy/systemd/development-security-log-dump.timer` pasa a `*:15:00 UTC` (antes, diario a las
  04:15). Sigue sin instalarse en el repositorio; la instalación es del host.
- **Medido en producción (solo lectura, 2026-12-24):** ~0,55 MB/h en total (worker 0,47; web 0,074; BD 4,4 MB en 794 h,
  ~0,005 MB/h). Con ese volumen el json-file no llega a 50 MB en semanas: **manda la edad, no el tamaño**. El presupuesto
  es un parámetro del host (`DS_LOG_JSON_BUDGET_BYTES_PER_HOUR`); el coordinador lo mide.
- **Comprobación de tamaño:** `check-retention.sh` falla (rc 1) si el json-file activo de un contenedor controlado
  alcanza `DS_LOG_JSON_FAIL_BYTES` (obligatoria, sin valor por defecto). Cuenta en `oversize=N`.
- **Temporizador de vigilancia:** `deploy/systemd/development-security-log-watch.{service,timer}` ejecuta
  `json-log-watch-all.sh` a :05 UTC. Las alertas salen por stdout → journal del host. rc 3 no marca la unidad como fallida.
  Sin correo ni servicios externos.
- **Presupuesto y alerta:** 25 MB/h por contenedor (la mitad del `max-size`); alerta si el fichero activo llega al 80%,
  si la tasa medida entre muestras supera el presupuesto, si el fichero rota entre muestras o si desaparece un rotado.
- **Medición:** `scripts/log-dump/json-log-watch-all.sh` (cada hora, junto al volcado) llama a
  `scripts/log-dump/json-log-watch.mjs` por contenedor del proyecto. Guarda la muestra en `$DS_LOG_DUMP_STATE_DIR/json-watch.json`.
  Salida 3 con alertas. Todas sus variables son obligatorias (`DS_LOG_JSON_MAX_BYTES`, `DS_LOG_JSON_ALERT_PCT`,
  `DS_LOG_JSON_BUDGET_BYTES_PER_HOUR`).
- **Pendiente:** instalar el servicio y el temporizador en el host (decisión del desarrollador) y completar
  `DS_LOG_JSON_MAX_BYTES`, `DS_LOG_JSON_ALERT_PCT`, `DS_LOG_JSON_BUDGET_BYTES_PER_HOUR`, `DS_LOG_JSON_FAIL_BYTES` en
  `/etc/desarrollo-seguro/log-dump.env`.

### 20.9 Base de datos: procedimiento de activación (E2, no ejecutado)

- `scripts/log-dump/db-logging-collector.sh check|apply|revert`. **No se ejecuta desde el repositorio.** Lo lanza el
  coordinador en el VPS con aprobación explícita (`DS_DB_APPROVAL`) y dentro de la ventana
  `DS_DB_WINDOW_UTC_HOURS` (baja carga).
- `apply`: comprobaciones previas (contenedor en marcha y sano, PostgreSQL ≥ 19, `logging_collector` apagado,
  sesiones activas ≤ `DS_DB_MAX_ACTIVE_SESSIONS`, espacio libre ≥ `DS_DB_MIN_FREE_KB`, ventana); respaldo de los
  valores y de `postgresql.auto.conf`; marcador `applied` (impide un segundo reinicio); `ALTER SYSTEM` de
  `logging_collector=on`, `log_directory=log`, `log_filename=postgresql-%Y-%m-%d.log`, `log_rotation_age=1d`,
  `log_rotation_size=0`, `log_truncate_on_rotation=on`, `log_file_mode=0640`; **un único `docker restart`**; comprobaciones
  posteriores (valores y una sonda `RAISE LOG` que debe aparecer en `$PGDATA/log`).
- Si una comprobación posterior falla, revierte: restaura los valores guardados y hace **otro** reinicio (código 8). Si la
  reversión falla, código 9: intervención manual.
- `revert`: restaura los valores previos con un reinicio y comprueba `logging_collector`.
- **Recomendación vigente (datos reales):** no activar `logging_collector`. PostgreSQL hoy escribe a su json-file
  (no hay `$PGDATA/log`), y el volumen es ínfimo. Modo `quiet`: `log_connections` y `log_disconnections` a `off`
  recargando la configuración, **sin reinicio** (prueba: `db-logging-collector.integration.mjs`, 7/7).
- **Residual:** los mensajes de rechazo (p. ej. «no pg_hba.conf entry for host») pueden llevar la IP del cliente y
  no se silencian por parámetro. No pasan por el filtro. Abierto: cómo acotar el json-file de la base de datos a 30 días
  sin reiniciarla fuera de ventana (recreación en ventana con la base de datos en el volcado, o aceptar la excepción).
- Prueba: `scripts/db-logging-collector.integration.mjs` contra `pgvector/pgvector:0.8.7-pg19-trixie` efímero (7 pruebas,
  en verde: previas, ventana, sin aprobación, apply con un reinicio y sonda, segunda aplicación, quiet sin reinicio,
  revert). Nunca toca una base real.

### 20.5 Base de datos: sin rotación por edad sin reinicio (E2, decisión del desarrollador)

- La base de datos **no se recrea ni se reinicia**, ni en el primer despliegue ni en `over-age` ni en `full`.
- Su json-file de Docker solo rota por tamaño. Sin reinicio no hay forma de acotarlo a 30 días:
  - `logging_collector` es un parámetro de contexto *postmaster*: exige reinicio. Es **requisito de activación**
    (no ejecutado en el VPS): `logging_collector=on`, `log_directory` en un volumen propio, `log_rotation_age=1d` y
    `log_truncate_on_rotation=on`, aplicado en una ventana aprobada con reinicio planificado. El procedimiento y su
    prueba en PostgreSQL 19 efímero están en §20.9.
  - Truncar el json-file activo desde fuera (o moverlo) puede perder líneas y no se hace.
  - Las opciones `max-size`/`max-file` de `json-file` solo se fijan al crear el contenedor (también exigen recrearlo).
- Consecuencia hasta activarlo: el ciclo detecta líneas viejas de la base de datos y **se detiene** (código 8 en
  `over-age`; código 6 en `check-retention` si `full` o la comprobación diaria las ven). El desarrollador decide entre
  (a) activar el requisito con reinicio planificado y aceptar la excepción temporal, o (b) mantener la fórmula alternativa
  y declararla en la política. Hasta entonces, la garantía de 30 días **no cubre** los logs de la base de datos.

## 21. Riesgos operativos del primer despliegue (planificación, lote 2, RO)

Alcance: solo planificación. No se ha ejecutado nada en ningún host ni se ha modificado código. Base de lo revisado:
`nodo/E2` (7af9df48, es también el HEAD de `nodo/RO`), `nodo/D2b` (9c6edae9) y `nodo/U1` (ff8fc337). En esta copia local
`nodo/U1` **no** es ancestro de `origin/main` (`git merge-base --is-ancestor`), aunque la referencia remota puede estar
desactualizada (no se ha hecho fetch). `nodo/E2` y `nodo/D2b` tampoco lo son. Las citas `ruta:línea` apuntan a la versión de
cada rama indicada; sin prefijo, a `nodo/E2`.

Datos de producción usados (§20.8): ~0,55 MB/h en total (worker 0,47; web 0,074; BD 4,4 MB en 794 h, ~0,005 MB/h); json-file
sin rotación en la BD; journald de 837 MB; BD sin `logging_collector`.

Formato de cada riesgo: **comprobación previa** (solo lectura, sin imprimir valores ni contenido de logs), **señal de fallo**
y **rollback**. Los comandos con `<…>` requieren el identificador del host; ninguno imprime secretos.

### 21.1 Filtro de error_log de nginx no arrancado por el despliegue (E2) — riesgo alto

- El despliegue no levanta `development-security-error-filter`: `up --no-deps --wait` de `development-security-web`
  (`scripts/deploy-development-security-analysis.sh:122-126`) no arranca sus dependencias, y la lista de `pre-replace.sh`
  (`:112-115`) tampoco lo incluye. El servicio existe en `compose.production.yaml:512-531` y `web` lo declara en
  `depends_on` con `service_started` (`compose.production.yaml:557-560`), pero esa dependencia no se aplica con `--no-deps`.
- El FIFO `error.pipe` lo crea el filtro (`docker/nginx-error-filter.sh:13`). nginx lo usa como `error_log`
  (`docker/nginx-development-security.conf:18`). Si el FIFO no existe al arrancar nginx, el arranque puede fallar (no
  verificado con nginx real en este lote; la prueba `scripts/nginx-error-pipe.integration.mjs` crea el filtro antes).
- **Comprobación previa:** `docker compose -p desarrollo-seguro -f compose.production.yaml ps -a development-security-error-filter`
  y `stat -c '%F %a %U' "$DS_LOG_NGINX_ERROR_DIR/error.pipe"` (como root; «No such file» es lo esperado antes del primer arranque).
- **Señal de fallo:** `web` no llega a «healthy» en `--wait` del paso de `:122-126`; el log de `web` indica que no abre
  `/var/log/nginx-ds/error.pipe`. Con `web` caído, el sitio público no responde.
- **Rollback:** arrancar primero el filtro (`docker compose -p desarrollo-seguro -f compose.production.yaml up --detach --no-deps --wait development-security-error-filter`)
  y después `web`. Si no se puede, revertir la configuración de `web` a la imagen y conf anteriores. Corregir el despliegue
  para que incluya el filtro antes de `web` (decisión de implementación; no se hace en este lote).

### 21.2 Variables DS_LOG_* obligatorias: lista incompleta y timers sin ellas

- El despliegue exige 17 variables antes de efectos (`scripts/deploy-development-security-analysis.sh:37-41`), incluida
  `DS_LOG_JSON_FAIL_BYTES` sin valor por defecto. **No** exige `DS_LOG_JSON_MAX_BYTES`, `DS_LOG_JSON_ALERT_PCT` ni
  `DS_LOG_JSON_BUDGET_BYTES_PER_HOUR`, que `scripts/log-dump/json-log-watch-all.sh:12-14` exige con `:?`.
- Los timers no heredan el entorno del despliegue: leen `/etc/desarrollo-seguro/log-dump.env`
  (`deploy/systemd/development-security-log-watch.service:15`, `…-log-recreate.service:14`, `…-log-dump.service:15`).
  `DS_LOG_DUMP_PROJECT` lo exporta solo el despliegue (`scripts/deploy-development-security-analysis.sh:55`; §20.3, `:808`),
  así que debe estar también en el fichero. El fichero está fuera del repositorio.
- **`DS_LOG_JSON_FAIL_BYTES` no está en `scripts/log-dump/recreate-cycle.sh`** (comprobado con `grep` en `nodo/E2`: `require_env`
  en `:37-40` no la incluye), pero `finish()` llama a `check-retention.sh` (`recreate-cycle.sh:113`), que sí la exige
  (`check-retention.sh:11-12`). Si falta, el ciclo **ya ha recreado** servicios y sale con 6 (`cycle=check_failed`). La
  promesa «fallo cerrado antes de cualquier efecto» solo cubre la puerta de volcado.
- **Comprobación previa (solo nombres de variables):** `cut -d= -f1 /etc/desarrollo-seguro/log-dump.env | sort` y
  `stat -c '%U:%G %a' /etc/desarrollo-seguro/log-dump.env`. Debe contener las 17 del despliegue más las 3 `DS_LOG_JSON_*`
  y `DS_LOG_DUMP_PROJECT`.
- **Señal de fallo:** `journalctl -u development-security-log-watch -n 20 -o cat` muestra `falta la variable …` o
  `definir DS_LOG_…`; la unidad termina con código 2 (`SuccessExitStatus=3` solo tolera 3,
  `deploy/systemd/development-security-log-watch.service:18`).
- **Rollback:** no instalar ni activar los timers hasta completar el fichero. Si ya están activos:
  `systemctl disable --now development-security-log-watch.timer development-security-log-recreate.timer development-security-log-dump.timer`.
  Antes de implementar, añadir `DS_LOG_JSON_FAIL_BYTES` a `require_env` de `recreate-cycle.sh` (decisión de implementación).

### 21.3 Recreación de contenedores en el primer despliegue y la base de datos

- El `compose` de `nodo/E2` añade `logging: *ds-json-logging` a todos los servicios, también a la BD
  (`compose.production.yaml:10`). Docker aplica `max-size`/`max-file` solo al crear el contenedor (§20.5).
- El despliegue recrea con `up --no-deps --wait` a coordinator, auditor, api, worker, schedulers y web
  (`scripts/deploy-development-security-analysis.sh:116-126` y `:146-150`), tras `pre-replace.sh` (`:112-115`), que para,
  vuelca y copia holds. La BD **no** está en esas listas, así que el despliegue no la recrea; el compose ya no coincide con
  su contenedor hasta que alguien la recree.
- La recreación de BD está rechazada en `recreate-cycle.sh:44-50` (`database_never_recreated`). Cualquier `up` futuro de la BD
  sin `--no-deps` la recrearía y reiniciaría; por eso §20.5 pide decidirlo.
- **Comprobación previa:** `docker inspect -f '{{.State.StartedAt}}' "$(docker compose -p desarrollo-seguro -f compose.production.yaml ps -q development-security-database)"`
  antes y después del despliegue; y `docker inspect -f '{{.HostConfig.LogConfig.Config}}'` sobre la BD (muestra `max-size`/`max-file`, no secretos).
- **Señal de fallo:** `StartedAt` de la BD cambia sin orden de reinicio (debe permanecer igual); en `docker compose … ps` la
  BD sale como «Up … (healthy)» con `StartedAt` nuevo.
- **Rollback:** los servicios recreados ya tienen su volcado previo (`pre-replace.sh`). Revertir `compose.production.yaml` a
  `72fd3f87` y `up --no-deps --wait` de los servicios afectados. No se pierden líneas porque el volcado es previo. Si la BD
  se reinicia por error, no hay volcado propio de BD (§19 y §20.5 la excluyen): el rollback es restaurar el servicio.

### 21.4 Despliegue que se detiene en la BD por `over-age` (código 8)

- El paso final `bash scripts/log-dump/recreate-cycle.sh over-age` (`scripts/deploy-development-security-analysis.sh:160`)
  sale con 8 si la BD tiene líneas de más de 30 días o sin fecha (`recreate-cycle.sh:155-158`). La BD sirve 794 h
  (§20.8, `:896-897`), así que las tiene. El despliegue entonces sale con 4 (`deploy:160-163`), **después** de haber
  recreado los servicios de la aplicación, y `check-retention.sh` (`deploy:164`) no llega a ejecutarse.
- Esto no es un bloqueo irresoluble según §20.2 (`:797-804`), pero la BD no se puede recrear (§21.3), y el purgado solo
  toca ficheros rotados (`purge-json-logs.sh:6-8`), así que el json-file activo de la BD no se limpia.
- **Comprobación previa (solo contadores):** `( set -a; . /etc/desarrollo-seguro/log-dump.env; set +a; bash scripts/log-dump/check-retention.sh )`.
  Imprime `retention-check status=… old=… unknown=… oversize=…` y no muestra contenido de líneas (`check-retention.sh:2, :50`).
- **Señal de fallo:** salida `recreate=refused reason=database_over_age service=development-security-database old_or_unknown=N`
  (código 8) y `development_security_log_retention_failed` (código 4 del despliegue).
- **Rollback:** no hay rollback de datos (nada se ha borrado). Se decide entre activar §20.9 con reinicio planificado o
  aceptar la excepción (§20.5). Hasta entonces, el estado del despliegue es «código aplicado, retención no verificada»;
  el informe debe decirlo así (norma 24 de AGENTS).

### 21.5 Migración 100 de nodo/D2b (`100_tls_certificate_forensics.sql`)

- **Tabla antigua.** `CREATE TABLE IF NOT EXISTS` (`nodo/D2b:…/100_tls_certificate_forensics.sql:6`) no altera una tabla que
  ya exista. La única comprobación de forma es que exista una FK hacia `ds_public_audit_jobs` (`:38-48`). Una tabla con
  esa FK y otras columnas pasa el `DO` y falla después al crear el índice de `expires_at` (`:50-51`) o no tiene los `CHECK`.
  El comentario de `:37` («no adopta en silencio una tabla») sobrestima lo que hace el `DO`.
- **Parche dinámico de la función.** `:78-102` reemplaza en el texto de `pg_get_functiondef('public.ds_validate_check_result_before_insert()')`
  la cadena `WHEN 'hostnameMatches' THEN 'boolean'`. La función se redefine por parches en 080, 082, 083 y 093
  (`origin/main`), así que si la cadena cambia, `:95-98` aborta con `certificate_failure_reason_contract_extension_failed`.
  No verificado contra PostgreSQL en este lote.
- **Transacción.** `run-migrations.ts:216` hace `BEGIN` y `:245` `ROLLBACK`, así que un fallo deja la BD como estaba.
  El `compose run --rm --no-deps development-security-migrate` (`scripts/deploy-development-security-analysis.sh:107-108`)
  sale distinto de cero y el script (`set -euo pipefail`, `:2`) para antes de los `up` (`:116-126`).
- **Numeración.** `origin/main` ya tiene 098 y 099 (`run-migrations.ts:206-207` en `origin/main`). `nodo/D2b` salta de 097 a
  100 (`nodo/D2b:…/run-migrations.ts:200`). Si la fusión descarta 098/099, esas migraciones no se aplican en producción.
- **Comprobación previa (solo lectura, dentro del contenedor de BD, sin imprimir credenciales):**
  `docker exec -i <BD> sh -c 'psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"'` con esta consulta por stdin:
  `SELECT to_regclass('public.ds_tls_certificate_forensics');`
  `SELECT max(version) FROM ds_schema_migrations;`
  `SELECT position('WHEN ''hostnameMatches'' THEN ''boolean''' IN pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure));`
  `SELECT position('certificateFailureReason' IN pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure));`
  La tabla debe ser `NULL`; la cadena debe aparecer (>0) y `certificateFailureReason` no (0).
- **Señal de fallo:** `migrate` sale con código distinto de cero; mensajes `tls_certificate_forensics_unexpected_shape` o
  `certificate_failure_reason_contract_extension_failed`.
- **Rollback:** si falla, `ROLLBACK` automático y nada cambia. Si ya se aplicó, no hay migración inversa en el repositorio:
  el rollback es restaurar un volcado de la BD tomado **antes** (no verificado que exista ese procedimiento en el VPS).
- **Permisos.** `nodo/D2b:apps/desarrollo-seguro/persistence/src/provision-database.ts` (hunk `@@ -395,6`) añade `GRANT INSERT … TO ds_worker`.
  El despliegue no invoca el aprovisionamiento. En el repositorio solo aparece en el laboratorio
  (`scripts/run-development-security-public-audit-lab-01.sh:173`) y como script de `apps/desarrollo-seguro/persistence/package.json:48`.
  Sin ese `GRANT`, el worker no puede insertar la evidencia TLS. Quién lo ejecuta en el VPS **no está verificado**.

### 21.6 Units y timers de systemd (no instalados)

- Las unidades `deploy/systemd/development-security-log-{dump,recreate,watch}.{service,timer}` se instalan a mano en el host
  (`…log-dump.service:1-3`, `…log-watch.timer:2`). Corren como `ds-deploy` (`…log-dump.service:13`) en `WorkingDirectory=/srv/ds`
  (`:16`) y necesitan acceso a Docker: `json-log-watch-all.sh` llama a `docker ps` y `docker inspect` (`:19-20`).
- El temporizador de recreación es diario a las 03:00 UTC con `Persistent=true` (`…log-recreate.timer:7-8`). Si el host
  estuvo apagado a esa hora, `Persistent` lo lanza al arrancar, fuera de la ventana: `recreate-cycle.sh full` sale con 4
  (`recreate-cycle.sh:129-130`) y la unidad queda en estado fallido sin que haya un problema real.
- El volcado es horario (`…log-dump.timer:7`), mientras que el comentario de `…log-recreate.timer:2` y de
  `recreate-cycle.sh:7` dice «antes del volcado diario de las 04:15». El comentario está obsoleto.
- El volcado exige que el spool sea tmpfs (`scripts/log-dump/dump.sh:22`). Si no lo es, cada hora falla.
- **Comprobación previa:** `systemd-analyze verify deploy/systemd/development-security-log-*.service deploy/systemd/development-security-log-*.timer`
  (sobre ficheros del repositorio), `findmnt -n -o FSTYPE -T "$DS_LOG_DUMP_SPOOL_DIR"` (esperado `tmpfs`), `id -nG ds-deploy`
  (esperado `docker`).
- **Señal de fallo:** `systemctl --failed`; `systemctl list-timers 'development-security-log-*'` sin próxima ejecución.
  Con `journalctl -u … -o cat`, mirar solo el código de salida y los mensajes de estado.
- **Rollback:** `systemctl disable --now` de los tres temporizadores y borrado de las unidades copiadas en `/etc/systemd/system`.

### 21.7 Conflicto previsible nginx/compose entre nodo/U1 y nodo/E2 — riesgo alto

- **`error_log` incompatible.** `nodo/U1:docker/nginx-development-security.conf:19` fija `error_log /dev/stderr crit;`.
  `nodo/E2:docker/nginx-development-security.conf:18` fija `error_log /var/log/nginx-ds/error.pipe warn;`. Ambas ramas
  cambian el mismo bloque (`access_log`/`error_log`), así que la fusión produce conflicto textual. Los tests son mutuamente
  excluyentes: `nodo/U1:scripts/test-development-security-log-policy.mjs:44-47` exige stderr en `crit` y prohíbe `warn`;
  `scripts/development-security-log-limits.spec.mjs:60-61` exige el FIFO y prohíbe stderr;
  `scripts/log-retention-e2.spec.mjs:476-477` lo repite.
- **`logging` duplicado y valores distintos.** Ambas ramas añaden un ancla al inicio de `compose.production.yaml` y un
  `logging:` a los mismos servicios. Si se fusionan a mano, queda una clave `logging` repetida, que el `docker compose config --quiet`
  del despliegue (`scripts/deploy-development-security-analysis.sh:99`) debe rechazar. Además los valores no coinciden:
  U1 usa `10m`/`3` (`nodo/U1:compose.production.yaml:1-8`); E2 usa `50m`/`5` (`compose.production.yaml:1-6`), que es la
  decisión D9 (`agentic-guidelines/…/persistent-logs-dump.md:527`). Con `10m`/`3` y 0,47 MB/h del worker, el json-file
  retiene unas 64 h, y el margen de 30 días depende de que el volcado horario lo haya recogido antes de la rotación.
  Con `50m`/`5`, ~22 días (5 × 50 MB / 0,47 MB/h ≈ 532 h).
- **Filtro solo en E2.** `web` gana `volumes` y `depends_on` del filtro (`compose.production.yaml:532-560`). U1 no los tiene.
- **Política de privacidad.** Ambas tocan `desarrollo-seguro/politica-de-privacidad.html`, y U1 también
  `doc/development-security-privacy-policy.md`. §20.7 (`:886-887`) dice que el texto del dictamen 32 **no** se publica,
  porque la implementación no cubre todas sus afirmaciones. Antes de fusionar U1 hace falta la decisión jurídica.
- **Pruebas compartidas.** `scripts/test-public-site-pages.mjs` cambia en ambas (U1 +3, E2 +5): probable conflicto.
- **Comprobación previa (sin tocar refs ni worktree):** `git merge-tree --write-tree nodo/E2 nodo/U1; echo rc=$?`
  (requiere git ≥ 2.38). Un código distinto de 0 indica conflictos. Por separado,
  `git merge-base --is-ancestor nodo/U1 origin/main; echo $?` tras un fetch autorizado.
- **Señal de fallo:** conflicto en `compose.production.yaml` o `docker/nginx-development-security.conf`; `config --quiet` con
  «mapping key "logging" already defined»; tests de `log-limits`, `log-retention-e2` o `test-development-security-log-policy` en rojo.
- **Rollback:** no fusionar U1 sin decidir `error_log` y `logging`. Si ya se fusionó, `git revert` del merge (no `reset`).
  Si el primer despliegue incluye la conf de U1 con `stderr crit`, el filtro queda sin escritor y las IP vuelven a
  stdout/json-file (ver §20.7 y el filtro `docker/nginx-error-filter.sh:7-8`).
- **Orden.** Si U1 entra en `origin/main` antes que E2, E2 (base `72fd3f87`) debe volver a fusionarse con `origin/main`.
  Eso no se hace desde este lote (normas 4 y 33 de AGENTS).

### 21.8 Journald (plantilla, no aplicada) — 837 MB

- `deploy/journald/development-security-journald.conf:8-10` fija `MaxRetentionSec=21d`, `MaxFileSec=1d`, `SystemMaxUse=1G`.
  El journal es **compartido** con otros servicios del VPS (`deploy/journald/apply-journald.sh:3-4`). Con 837 MB de uso y un
  tope de 1 GiB, el recorte por tamaño puede empezar pronto. El recorte por edad borra entradas de terceros con más de 21 días.
- `apply-journald.sh --apply` reinicia `systemd-journald` (`:56`). Las entradas borradas por el recorte **no se recuperan**,
  así que es irreversible: requiere decisión del desarrollador (§20.4 punto 2).
- **Comprobación previa:** `journalctl --disk-usage`, `ls -l /etc/systemd/journald.conf.d/`,
  `deploy/journald/apply-journald.sh --validate deploy/journald/development-security-journald.conf` (sin escribir).
- **Señal de fallo:** `journalctl --disk-usage` se acerca a 1 GiB; errores de otros servicios por logs ausentes.
- **Rollback:** solo parcial: quitar el fichero de `journald.conf.d` y reiniciar `systemd-journald`. Lo borrado por el recorte no vuelve.

### 21.9 Filtro de nginx: arranque, fallo cerrado e imagen

- **Carrera al arrancar.** `depends_on` solo espera a que el filtro esté *arrancado*, no a que haya creado el FIFO (ver
  §21.1). Riesgo de arranque fallido de `web` en el primer ciclo.
- **Fallo cerrado con pérdida.** Mientras el filtro no lee, las líneas de nginx se descartan (EPIPE) y no se recuperan
  (`docker/nginx-error-filter.sh:7-8`; §20.7 `:878-880`). No hay alerta de esa pérdida. La vigilancia de json-file no
  cubre el `error_log` del filtro.
- **Filtro como PID 1 con `0<>`** (`docker/nginx-error-filter.sh:5-6`): si muere, Docker lo reinicia
  (`restart: unless-stopped`, `compose.production.yaml:515`). Cada reinicio pierde líneas durante la ventana.
- **Imagen.** El filtro usa `node:26.13.1-alpine3.24` (`compose.production.yaml:513`). El despliegue no hace `pull`
  de esa imagen; si no está en el host, `up` la intenta bajar.
- **Comprobación previa:** `docker image inspect node:26.13.1-alpine3.24 --format '{{.Id}}'`;
  `docker inspect -f '{{.RestartCount}} {{.State.Status}}' "$(docker compose -p desarrollo-seguro -f compose.production.yaml ps -q development-security-error-filter)"`.
- **Señal de fallo:** `RestartCount` crece; `docker logs` del filtro con errores (sin imprimir líneas de usuario); `web` con
  EPIPE en su log de errores; `test -p "$DS_LOG_NGINX_ERROR_DIR/error.pipe"` falla.
- **Rollback:** parar `web` y revertir su `error_log` a la conf anterior (`docker/nginx-development-security.conf` de `72fd3f87`),
  sin filtro. Eso reintroduce IP en stdout: solo como medida temporal con decisión del desarrollador.

### 21.10 Dudas documentales que pueden inducir a error al operar

- `scripts/deploy-development-security-analysis.sh:7-9` dice que el primer despliegue «puede interrumpir … la base de datos».
  §20.5 y `recreate-cycle.sh:44-50` dicen que nunca se recrea. Prevalece §20.5; corregir el comentario.
- §20.3 (`:808-813`) no lista `DS_LOG_JSON_*` ni `DS_LOG_DUMP_PROJECT` como variables del host, aunque §20.8 (`:910-912`)
  las marca como pendientes. Completar §20.3 junto con §21.2.
- `recreate-cycle.sh:7` y `deploy/systemd/development-security-log-recreate.timer:2` citan el «volcado de las 04:15»,
  que ya no existe (§20.8: horario).

### 21.11 Qué no se ha verificado

- Ningún comando de §21 se ha ejecutado en host ni contra PostgreSQL, nginx o systemd reales.
- El comportamiento de nginx al abrir un `error_log` que no existe no se ha reproducido aquí.
- El orden exacto de aprovisionamiento y migraciones en el VPS, y el contenido de `/etc/desarrollo-seguro/log-dump.env`, son desconocidos.
- La existencia de una copia de seguridad de la BD previa al despliegue no está verificada.
