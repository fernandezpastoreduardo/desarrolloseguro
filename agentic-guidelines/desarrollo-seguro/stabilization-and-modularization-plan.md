# Plan propuesto de estabilización y modularización

Fecha de actualización: 30-11-2026. Base inspeccionada originalmente:
`2e1555929b77af0eb160027cc0a609b2b8d727f0`.
Estado: P0 y P1 completadas y verificadas en `main` y producción; las correcciones
concretas de P2 autorizadas también están integradas y desplegadas. No se cambiaron
criterios de informe. P3/P5, la modularización amplia P4 y el cierre de deuda P6
mantienen sus límites y decisiones pendientes: este estado no los autoriza.

## Objetivo y límites

Recuperar un desarrollo controlado, comprensible y extensible. La auditoría pública
debe funcionar para URLs HTTPS arbitrarias admitidas por la política de seguridad;
la certificación debe admitir clientes mediante configuración e identidad verificadas.
No se sustituye una comprobación fallida por una etiqueta favorable, ni se reduce
la cobertura para conseguir puntuaciones o pipelines verdes.

Durante la estabilización se propone suspender nuevas features y despliegues de
producto hasta aprobar y superar la puerta correspondiente. Continúan el diagnóstico,
las pruebas aisladas y las correcciones acordadas. No se modifica otro proyecto.
Cada paquete de abajo se ejecuta como tareas pequeñas con revisión independiente.

Se conserva la filosofía de incumplimientos legales acreditados, su evidencia,
preceptos, autoridad y consecuencias económicas. Un error del auditor no acredita
cumplimiento del sitio ni borra un incumplimiento ya demostrado. Cambiar criterios,
pesos, conclusiones o información del informe requiere aprobación explícita previa.

## Diagnóstico comprobado al iniciar la estabilización

| Evidencia | Consecuencia |
| --- | --- |
| `web/src/public-scan-portal/public-scan-portal.tsx`: 3.703 líneas; HTTP, polling, validadores, presentación y conclusiones | Varias responsabilidades cambian juntas; política duplicada en UI |
| `loadTargetStatus` borra autorización; autoenvío usa una excepción; retry no la usa (`:613,637,692,835,1007`) | El reintento puede terminar sin enviar ninguna solicitud |
| El test de error comprueba visibilidad, no clic y recuperación; retry carece del selector de estilo del formulario | El bug atraviesa la batería actual |
| `worker/src/privacy-browser-observer.ts:231-299`: presupuesto global y catch que devuelve todas las fases desconocidas | Un error tardío puede borrar evidencia anterior válida |
| `worker/src/privacy-public-browser-evidence.ts:57`: publica métricas solo con perfil completo | Se pierden medidas parciales válidas antes de llegar a la UI |
| `core/src/scan-ingestion-policy.ts:489-525`: normaliza DS-QUAL-02 sin conservar diagnóstico de rendimiento | La causa termina como «Comprobación DS-QUAL-02: unknown.» |
| `worker/src/docker-runtime-coordinator-runner.ts`: al validar el resultado no pasa la ruta exacta al parser, que por defecto exige `/` | Una auditoría de ruta/query válida se rechaza como `executor_response_invalid` y no genera informe |
| `persistence/src/scan-store.ts`: los fallos terminales solo se consultan cuando la URL no se especifica; las migraciones borran la URL al terminar el job | La consulta por URL exacta oculta el fallo y muestra `not_scanned`, sin diagnóstico ni retry claro |
| Hardcodes de Grumphya en contratos/auth/reader/worker/API/SQL; DesarrolloSeguro usa registro especial | Autoauditoría y nuevos clientes no siguen un mecanismo común |
| Playwright usa Vite dev y API interceptada; smoke productivo solo admite dos dominios | Las puertas no demuestran el recorrido completo de un dominio nuevo |
| Hooks presentes pero sin `core.hooksPath` configurado aquí; pre-push solo comprueba migraciones | No puede afirmarse que precommit/push ejerzan todas las garantías |
| En la inspección inicial, Sonar local tenía un análisis anterior al release y el puerto 9000 no era accesible | Quedó pendiente actualizar la baseline; P0 la obtuvo después y su estado está anotado en el registro de ejecución |

La consulta de solo lectura al informe vigente de referencia conservaba inventarios
inicial/aceptación/rechazo completos de dos cookies catalogadas, con criterios de
Privacidad desconocidos. Rendimiento registraba errores de adquisición en ambos
perfiles. Esto prueba discrepancias entre capas, no determina por sí solo la causa
de cada fallo de Chromium. No se conocen las ejecuciones fallidas de las dos webs
nuevas: no se inventa su causa ni se condiciona el plan a conocer esos dominios.

## Arquitectura objetivo propuesta

Conservar inicialmente monorepo y procesos existentes. No añadir microservicios,
frameworks ni dependencias para realizar la separación.

1. **Contratos**: esquemas de entrada/salida versionados, estados, evidencia,
   diagnósticos y compatibilidad. Una única definición canónica por contrato;
   las restricciones SQL se validan contra el mismo corpus que TypeScript.
2. **Dominio puro**: reglas jurídicas, criterios, rúbricas, aplicabilidad y
   puntuación; no HTTP, SQL, React ni nombres de clientes.
3. **Casos de uso**: solicitar, ejecutar, renovar, reintentar, publicar y revocar.
   Coordinan interfaces pequeñas; no interpretan HTML ni producen textos de UI.
4. **Adaptadores**: navegador, red segura, catálogo, evidencia certificada y
   PostgreSQL. Conservan resultados independientes y causas acotadas por fase.
5. **Presentación**: cliente HTTP, controlador del ciclo de informe, presentadores
   y módulos Legalidad/Privacidad/Seguridad/Rendimiento, más componentes compartidos.
   El ensamblador compone categorías; no reevalúa consentimiento ni puntuación.

El análisis de cookies se divide en módulos independientes, sin un evaluador
central que mezcle sus responsabilidades:

1. **Detección de consentimiento y acceso a privacidad**: registra si aparece un
   mecanismo de consentimiento; si no aparece, comprueba por separado el enlace a
   la política de privacidad en el aviso informativo; y conserva el inventario
   observado antes de cualquier elección. La ausencia de consentimiento solo se
   trata como no aplicable cuando la evidencia también demuestra que no hay
   almacenamiento o acceso no esencial.
2. **Contraste de declaraciones e inventarios**: extrae las cookies y tecnologías
   declaradas y las compara con los inventarios observados por fase (primera
   entrada, rechazo y aceptación). Expone coincidencias, ausencias y elementos
   sin correspondencia; no decide por sí mismo si una cookie es técnica ni si
   existe un incumplimiento legal.
3. **Evaluación de la categoría técnica**: contrasta la finalidad declarada y el
   comportamiento observado de cada elemento que el sitio presenta como técnico
   con los criterios jurídicos aplicables. Produce evidencia y conclusión propias;
   no modifica los resultados de detección o de inventario.

Cada módulo tiene contrato, diagnóstico y pruebas independientes. Un ensamblador
solo presenta juntos sus resultados y procedencias; si una fase falla, conserva
los resultados válidos de las otras fases y señala qué módulo no terminó. No se
deduce que el enlace a privacidad, la etiqueta «técnica» del CMP o una coincidencia
de catálogo demuestren por sí solos el cumplimiento.

Cada aspecto debe conservar cobertura, evidencia, conclusión y diagnóstico técnico.
La ejecución distingue pendiente, ejecutando y terminada; terminar no implica
haber adquirido todos los datos. El contrato final de estados se aprueba en P3.
La ausencia de banner no demuestra exención de consentimiento. «Seguro · sin
cookies no técnicas» debe proceder del evaluador y evidencia suficiente, también
cuando existan cookies técnicas verificadas; cero coincidencias de catálogo no basta.

## Secuencia y puertas de salida

### P0. Inventario y baseline reproducible

- Mapear capacidades, entrypoints, scripts, hooks efectivos, jobs, imágenes, roles,
  migraciones, contratos y flujos reales. Registrar SHA y entorno por resultado.
- Recuperar Sonar local existente sin borrar volúmenes; obtener análisis actual y
  exportar issues, hotspots, complejidad, duplicación, cobertura, reglas y exclusiones.
- Registrar incidentes por request/job/run y release, con evidencia saneada y etapa;
  no almacenar tokens, valores de cookies ni query sensible en logs.
- Construir matriz requisito → riesgo → prueba ejecutada → artefacto. Explicitar
  qué puertas no prueban integración real.

Salida: inventario auditable, backlog de hallazgos con severidad/causa, baseline
Sonar actual o bloqueo técnico explícito; ninguna cifra histórica presentada como actual.

### P1. Laboratorio integral y reproducciones que fallen

- Ejecutar artefactos y migraciones de producción con API, cola, worker, runtime,
  proxy y PostgreSQL reales; conservar mocks solo en tests de unidades concretas.
- Laboratorio local controlado, sin dependencia de webs externas. Resolver hostnames
  sintéticos distintos por ejecución mediante infraestructura de pruebas aislada;
  no habilitar acceso privado ni desactivar SSRF en código de producción.
- Recorrido navegador → solicitud → ejecución → informe → UI con URL nunca vista,
  ruta/query, polling y recuperación. Dos URLs del mismo host no se confunden.
- El test de retry debe pulsar, comprobar nueva solicitud, admisión y resultado sin
  recargar. Cubrir teclado, foco y estilo en móvil/escritorio y claro/oscuro.
- Inyectar errores en adquisición, IPC, evaluación, SQL, lectura y presentación.
- Si una ejecución ya terminó las comprobaciones pero falla al validar o persistir
  el informe, el worker debe registrar el fallo en el job y aplicar el máximo de
  reintentos configurado; no puede dejarlo en `running` hasta que venza la lease.
  El informe solo aparece después de persistirse completo. El progreso de cada
  reintento debe corresponder al intento actual y el usuario debe recibir el estado
  terminal si se agotan los reintentos.
- Cada captura de cookies debe conservar y presentar hasta 15 pares de nombre y
  dominio observados, aunque no coincidan con el catálogo; debe mostrar el total,
  las coincidencias conocidas, las muestras omitidas y las fuentes aplicadas.
  Nunca se guardan valores de cookies. Una cookie sin regla coincide como
  «sin clasificar» y no se califica por ello como técnica o infracción. Se mantienen
  las capturas separadas de primera visita, rechazo y aceptación; los cambios de
  visualización no alteran la rúbrica legal.

Diseño de laboratorio recomendado: proyecto Docker desechable con DB/volumen,
certificado CA y hostname sintético únicos; fixture HTTPS solo en una red interna
sin ruta externa. Mantener API, cola, worker, coordinador, ejecutor, observador,
persistencia y UI reales. En las fronteras de salida usar adaptadores exclusivos de
prueba que conectan el hostname exacto al fixture y preservan Host/SNI/query. No
añadir modo de resolución permisivo ni allowlist de test a configuración de
producción. En el mismo corpus, verificar por separado que el adaptador de producción
rechaza loopback/RFC1918/link-local antes de abrir la conexión. El laboratorio puede
reutilizar definiciones y artefactos del Compose productivo solo con overrides y
recursos efímeros aislados; nunca debe acceder a sus servicios, redes, volúmenes o
secretos. El coordinador del laboratorio necesitará montar el socket Docker local
para crear los ejecutores.
El socket concede acceso amplio al daemon; por ello el test solo usará fixtures
controlados y nombres/volúmenes/redes únicos, y validará que cleanup afecte únicamente
a recursos etiquetados con el identificador de esa corrida.

Descomposición ejecutable de P1:

1. **LAB-01 · composición efímera**: servicios, nombres, redes, secretos y datos
   únicos por corrida; PostgreSQL vacío con migraciones reales; salida de UI solo en
   loopback; etiquetas de recursos para verificar cleanup. No parar ni reutilizar
   contenedores, redes o volúmenes preexistentes.
2. **LAB-02 · fixture HTTPS**: servidor local sin egreso, certificado con SAN para
   `scan-<run-id>.example.net` (no reservar `.test` ni `.example`); respuestas
   parametrizadas por path: página normal, consentimiento con cookies conocidas y
   timeout/recurso parcial. La query inocua se conserva de extremo a extremo.
3. **LAB-03 · adaptadores egress solo de prueba**: variantes de broker y proxy que
   invocan las implementaciones de scanner reales con resolver/conexión inyectados,
   limitados al FQDN efímero y fixture. Preservar Host/SNI/query; red `internal` sin
   salida externa. Las imágenes de producción y su configuración no reciben flags
   permisivos ni allowlists adicionales.
   El runtime coordinator mantiene su CLI productiva y apunta a un shim JS exclusivo
   de laboratorio mediante el parámetro de configuración ya existente
   `DS_RUNTIME_DOCKER_BINARY`. Cada imagen se construye con `--build-arg
   DS_LAB_RUN_ID=<run-id>` y lleva el certificado público en
   `/run/public-audit-lab/fixture.pem`; su tag incorpora ese run id. El shim acepta
   solamente las imágenes exactas
   `desarrolloseguro-public-audit-lab-broker:<run-id>` y
   `desarrolloseguro-public-audit-lab-privacy-egress:<run-id>` para inyectar las
   variables del broker y proxy. La imagen de navegador de prueba
   `desarrolloseguro-public-audit-lab-privacy-browser:<run-id>` parte de la imagen
   productiva de navegador y añade solo el entrypoint de confianza TLS del fixture
   y el certificado público; no requiere variables de configuración extra. Las tres
   imágenes se construyen sobre sus bases productivas ya creadas, con los build args
   `DS_LAB_RUN_ID`, `DS_LAB_BROKER_BASE_IMAGE`,
   `DS_LAB_PRIVACY_EGRESS_BASE_IMAGE` y `DS_LAB_PRIVACY_BROWSER_BASE_IMAGE`. El build
   helper comprueba SAN, ausencia de clave privada, tags exactos, label de corrida y
   carga las configuraciones en contenedores `--network none`. Agrega el label
   `com.desarrolloseguro.public-audit-lab.run=<run-id>` a `docker run`, `volume create`
   y `network create`; para las dos imágenes anteriores solo inyecta variables
   `DS_LAB_*` de hostname/alias/puertos/ruta del certificado. El certificado TLS
   público de la fixture se incorpora en la imagen de prueba por build context; el
   shim no intenta montar una ruta del contenedor coordinador como si fuera ruta del
   host. Otros argumentos, imágenes y subcomandos pasan intactos. Pruebas sin daemon
   cubren validación, passthrough, etiquetas e inyección limitada.
4. **LAB-04 · recorrido real**: navegador contra web construida; API, cola, worker,
   coordinador IPC, ejecución aislada, persistencia e informe reales. Sin interceptar
   las rutas API. Comprobar informe terminal visible, evidencia por perfil, retry
   posterior a error, nueva admisión y resultado sin recargar. La fixture de
   consentimiento debe exponer un enlace de política en la primera capa y permitir
   aceptar/rechazar de forma observable; comprobar snapshots completos antes de
   elegir, tras cada elección y tras recargar, con conteos que detecten rechazo y
   persistencia. El caso normal debe exigir las métricas y puntuación numéricas de
   ambos perfiles de Rendimiento; códigos diagnósticos por sí solos no satisfacen
   este gate.
   La red edge interna usa asignación IPAM automática de Docker; no fija subredes que
   puedan colisionar con redes locales o con rangos reservados por Docker Desktop.
   Los procesos de proxy del laboratorio conservan el protocolo productivo de
   readiness y estadísticas para que la fixture pruebe la misma integración.
   Si el job termina pero el navegador no aporta evidencia, la instrumentación
   del laboratorio registra únicamente el estado de cada flujo y contadores
   agregados de conexiones/bytes del proxy. No registra URL, contenido, valores
   de cookies ni dominios de navegación. Esto permite distinguir navegación no
   iniciada de fallo posterior sin convertir evidencia ausente en resultado
   favorable.
   Antes de iniciar Chromium, LAB-04 espera la señal de arranque del servidor HTTPS
   y verifica conectividad directa desde un contenedor temporal en la red interna de
   egress hasta la fixture con el certificado público del laboratorio, SNI y Host
   sintético, respuesta de consentimiento y cookie analítica sintética. Reintenta
   fallos transitorios de arranque durante unos segundos y, si persisten, registra
   estado de contenedor, señal de readiness, etapa y código de error. Ejecuta la
   fixture con el UID/GID del job que posee los archivos TLS temporales y usa
   herramientas disponibles en el runner, sin depender de `rg`. No muestra
   cuerpo ni cookie. Si pasa y el proxy sigue sin recibir bytes, el fallo queda
   localizado en la ruta proxy/túnel; si falla, el gate identifica la conectividad
   o TLS de la fixture.
   Para evitar depender de DNS de alias entre redes Docker, el adaptador de egreso
   conecta a la IP privada asignada por Docker a la fixture en la red egress de esta
   corrida. Conserva el hostname sintético para DNS/SNI/Host y valida que la IP
   proceda de la inspección del contenedor fixture y sea privada; no acepta destinos
   configurables por el usuario. El preflight directo usa la misma IP y el gate
   sigue comprobando el flujo DNS de la auditoría por separado.
   Criterio de aceptación adicional: ingestión, sanitización y proyección deben
   manejar hostnames genéricos válidos. Las redirecciones solo pueden permanecer en
   el hostname solicitado o su alias `www` correspondiente; ningún dominio de
   cliente queda codificado como allowlist. Las pruebas usan hostnames sintéticos y
   mantienen las restricciones de destino y SSRF. No se alteran criterios ni notas.
5. **LAB-05 · seguridad y limpieza**: solicitudes negativas de SSRF, intento de
   recurso externo bloqueado, DNS público/privado mezclado y egress efectivo; cerrar
   solo recursos con la etiqueta de la corrida. Comprobar que los contenedores,
   redes y volúmenes previos conservan su estado.

El coordinador de laboratorio requiere acceso al daemon Docker para crear trabajos
aislados. Su uso se limita a pruebas con fixture controlado y recursos de la corrida;
no se apunta a servicios productivos ni a dominios de terceros. La composición
productiva se usa como definición de base con overrides; no se inician servicios
productivos ni se reutilizan redes, volúmenes o secretos del despliegue.

Salida: reproducciones fallan por los bugs actuales y pasan únicamente al corregirlos;
el recorrido no depende de nombres ni resultados esperados de clientes conocidos.

#### Hallazgos LAB-04 confirmados el 28-11-2026

- Pasar al validador la ruta exacta de la URL domain-v5, incluida su query, igual
  que ya hacen el servidor IPC y los otros adaptadores. No relajar el contrato para
  aceptar un scope diferente.
- Al terminar el job, la fila borra `target_url` y no conserva una huella de la URL.
  El navegador retiene la URL exacta solo en memoria durante la solicitud; el informe
  persistido conserva la ruta y query auditadas según el alcance aprobado. El POST
  devuelve el UUID aleatorio del job para estados `queued`/`running`; el navegador lo
  usa para consultar el estado de ese job.
  La lectura de persistencia exige `jobId + hostname + profile_version=domain-v5` y
  devuelve únicamente estado, progreso, fallo técnico allowlistado o el informe
  asociado por `ds_scan_runs.job_id`. Los grants del rol de lectura deben cubrir solo
  las columnas necesarias para estas consultas, incluidos `ds_scan_jobs.trigger` y
  `ds_scan_runs.job_id`; una prueba Postgres debe ejecutar la lectura bajo `ds_api`.
  La lectura normal de una URL no adjunta fallos
  terminales de otros jobs del hostname. No exponer URL, token de lease ni texto de
  error sin sanear. Sin un `jobId` en memoria no se muestra un fallo técnico de otra
  solicitud; se conserva el informe disponible y se permite iniciar una revisión.
- El estado `failed` y el botón de reintento corresponden solo a un fallo técnico
  terminal del job completo antes de publicar su informe. Fallos, incumplimientos,
  resultados parciales o estados sin evidencia de criterios pertenecen al informe y
  nunca se convierten en fallo global reintentable. Los códigos de job quedan
  limitados a `SCAN_FAILURE_CODES`.
- Criterio de salida: una URL sintética con query genera un informe consultable tras
  el retry; si un job falla y se borra su URL, su `jobId` permite mostrar el estado y
  diagnóstico técnico solo a esa consulta. La ruta B del mismo hostname no recibe
  el error del job A. Un informe completo con criterios fallidos o sin resultado
  permanece `completed` y no muestra el mensaje técnico ni el botón de retry.
- La lista de diagnósticos aceptados por PostgreSQL debe incluir todos los códigos
  de arranque del broker definidos en el contrato TypeScript; comprobar persistencia
  en el test Postgres y en LAB-04. Un diagnóstico rechazado por SQL no puede dejar
  el job en ejecución ni ocultar el error terminal al usuario.
- En la prueba de IKEA `/es/es/` el usuario observó progreso que completaba y
  volvía a spinners sin informe ni error. El código sí permitía dejar `running`
  un job si la validación o persistencia fallaba tras ejecutar el auditor; una
  lease recuperada reiniciaba el progreso a pendiente. Se añadió terminación/retry
  acotado en esa frontera. Los logs disponibles en producción no contienen un
  error correlacionable con ese job, así que la causa específica de esa ejecución
  sigue sin confirmarse.
- El informe cacheado de `mediamarkt.es/es/` (28-11-2026) registra 2 cookies
  iniciales y 0 coincidencias del catálogo, pero guardó una lista de cookies vacía;
  el resumen agregado tenía cinco nombres. Las fases de aceptar y rechazar no
  tenían capturas publicadas y no había entradas de catálogo/proveedor. El
  detector de primera entrada de Chromium encontró el consentimiento, mientras
  una comprobación pasiva del HTML no lo encontró; no son la misma observación.
  La serialización anterior ocultaba los nombres sin regla coincidente. Se
  conserva ahora evidencia acotada por fase (nombre/dominio, sin valores) y se
  presenta como no clasificada; no basta el texto «siempre activa» del CMP para
  calificar una cookie como técnica o como incumplimiento.

### P2. Correcciones del recorrido y preservación de evidencia

Tareas independientes: (a) retry y autorización coherentes; (b) resultados por fase
de Privacidad con aislamiento de excepciones; (c) conservar métricas parciales;
(d) diagnósticos a través de ingesta/SQL/API; (e) progreso y terminación coherentes.

- Mantener presupuesto total y cuotas por fase sin aumentar límites a ciegas.
  Probar timeout, cancelación y cierre de contenedores/contextos.
- Alinear cada criterio con la evidencia necesaria: un problema de almacenamiento
  no oculta inventario de cookies; un fallo de proveedores no borra rechazo;
  móvil fallido no borra escritorio. No fabricar notas con requisitos ausentes.
- Definir deadline/lease, recuperación tras reinicio y finalización de trabajos
  huérfanos para que nunca queden spinners indefinidos ni duplicación de trabajo.
- Diagnóstico trazable por release/request/job/run/aspecto/fase, duración,
  presupuesto consumido, causa y reintento permitido. Retención y cardinalidad acotadas.
- Los errores del observador de Privacidad/Rendimiento que ya sean códigos operativos
  allowlistados conservan su categoría al llegar a logs y al estado del job; texto
  libre del error o datos de la URL no se registran.
- El contenedor de Chromium de Privacidad/Rendimiento se ejecuta con el UID/GID
  `pwuser` de la imagen y con su `tmpfs` escribible; el runtime no debe cambiar su
  identidad de sistema a un UID que no pueda usar el perfil del navegador.

Salida: corpus completo y parcial conserva valores entre todas las fronteras;
errores terminales explicados, retry efectivo y evidencia jurídica preservada.
Primer release de recuperación elegible solo al superar P1/P2 y las verificaciones
previas y recuperación de P7. La preparación de entrega segura se trabaja desde P0,
sin esperar al final del refactor.

#### Corrección acotada: proyección pública de bytes de Rendimiento

La proyección pública de `DS-QUAL-02` debe conservar `mobileTransferBytes` y
`desktopTransferBytes` en todo el rango que ya admite la ingesta (0 a 64 MiB).
El límite general de otros campos no cambia. No se modifica la fórmula, pesos,
umbrales ni puntuaciones de Rendimiento.

Criterios de aceptación:

- Los dos campos de transferencia mayores de 1.000.000 y hasta 64 MiB sobreviven
  `projectPublicEvidence("DS-QUAL-02", ...)`.
- Una respuesta pública con esos bytes conserva las métricas y las notas de móvil,
  escritorio y media que ya produjo la evaluación.
- Valores negativos, fraccionarios o superiores a 64 MiB siguen rechazándose en
  la frontera de ingesta/proyección correspondiente.
- La evidencia de otros controles conserva su límite público actual.

### P3. Contratos y políticas como fuente única

- Separar versión de esquema, scanner y política. Compatibilidad explícita.
- Corpus de escritura/lectura real con roles API/worker restringidos y permisos de
  producción. Probar payload completo, parcial, ausente, inválido e histórico requerido.
- Mover conclusiones inferidas por UI al evaluador; presentar consentimiento no
  requerido, desconocido y rechazo comprobado con razones distintas.
- Revisar `fail` técnico frente a incumplimiento jurídico acreditado: el diseño no
  debe afirmar ilegalidad por un timeout o por un umbral técnico de rendimiento.

Salida: añadir una métrica no exige mantener listas divergentes sin comprobación;
un payload válido no se rechaza por un scanner compatible; política y UI concuerdan.
Los cambios semánticos de evaluación se presentan al usuario antes de implementarse.

### P4. Refactor vertical y limpieza demostrada

- Separar primero controlador HTTP/polling/retry y contrato del portal; después
  cada categoría con su presentador. Revisar una extracción por vez.
- Dividir persistencia en repositorios de trabajos, informes, certificación y
  catálogo; separar orquestación de adquisición y evaluación.
- Mantener interfaces por responsabilidad. El número de líneas ayuda a detectar
  concentración; no se usa un límite arbitrario como definición de SOLID.
- Inventariar imports, exports, scripts, entrypoints Docker, rutas, HTML y assets,
  consumidores externos y lectores históricos antes de borrar código.
- Clasificar tests por comportamiento/riesgo: conservar, reescribir, duplicado,
  huérfano o reemplazado. Un test no ejecutado es primero una brecha de conexión;
  baja cobertura no demuestra código muerto. Revisar pruebas que solo inspeccionan
  texto fuente, conservando controles arquitectónicos de seguridad deliberados.
- Borrar implementación sustituida, fixtures inútiles y docs obsoletas en el mismo
  lote verificado. No mantener dos motores definitivos para una responsabilidad.

Salida: cambios de una categoría no requieren editar otras; todo borrado tiene
evidencia de uso y sustitución; contratos y recorridos mantienen sus resultados.

#### Seguimiento de salida P4 · 30-11-2026

- **Portal y presentadores: mayormente hecho.** HTTP/polling, DTOs, formularios,
  progreso, criterios, informes y secciones principales tienen fronteras y tests
  propios. El portal sigue siendo ensamblador grande; su lógica restante se
  revisará por responsabilidad y no por un umbral de líneas.
- **Persistencia: mayormente hecho.** `PostgresScanStore` delega informes,
  admisión, leases, certificación, readers, filas públicas y resolución de alias.
  Se revisará el límite final de cada façade y de catálogo/provisioning.
- **Adquisición, orquestación y evaluación: parcial.** Hay contratos y módulos por
  etapa, pero `docker-runtime-coordinator-runner.ts`,
  `privacy-browser-observer.ts`, `public-policy-crawler.ts` y
  `scan-ingestion-policy.ts` siguen requiriendo un inventario por responsabilidades
  antes de fijar sus siguientes cortes.
- **Inventario y limpieza: pendiente.** Falta completar consumers/imports/exports,
  scripts, entrypoints, assets/rutas/HTML y lectores históricos; clasificar tests
  por comportamiento y riesgo; y borrar código, fixtures o documentación solo
  si hay evidencia de sustitución. `worker/src/data/public-policy-language-catalog.ts`
  se eliminó por decisión del usuario; la instrucción anterior que exigía ese
  catálogo también se retiró. Se conserva compatibilidad de lectura de la versión
  antigua en informes históricos.
- **Cierre integrado: parcial.** Los lotes pasan sus suites, gates de laboratorio
  y CI; falta cerrar la lista completa de modularización/limpieza en el SHA final.
  No se hace deploy durante P4.

Este seguimiento no publica un porcentaje: el plan no pondera tareas y el
porcentaje no describe horas pendientes. El estado se determina por los cortes
enumerados como completos y pendientes y por sus gates.

#### Ejecución autorizada: cliente HTTP y controlador de polling (29-11-2026)

- Se creó `web/src/public-scan-portal/public-scan-api.ts` como frontera sin React
  para las lecturas de informe/estado/historial, polling por `jobId` y alta de
  análisis.
- `public-scan-polling-controller.ts` asume intervalo, cancelación y límite de
  lecturas; `public-scan-portal.tsx` conserva la navegación, la autorización, la
  identidad del trabajo y las decisiones de presentación de estados.
- El cliente usa el contrato JSON común, mantiene exactamente rutas, query,
  headers, `credentials: omit`, `cache: no-store`, body y `AbortSignal`; sus errores
  no incluyen contenido del servidor. Las respuestas 429 conservan el límite y el
  mensaje `Retry-After` previo.
- El polling mantiene el intervalo de 5 segundos y el máximo acumulado de 180
  lecturas por trabajo, incluso cuando la UI vuelve a crear el efecto al cambiar
  de estado. El contrato está en
  `agentic-guidelines/desarrollo-seguro/public-scan-polling-controller.md`.
- No cambian criterios, conclusiones legales, puntuaciones, estados ni textos de
  producto. La especificación está en
  `agentic-guidelines/desarrollo-seguro/public-scan-api-client.md`.
- Verificación local completa: quality/lint/tipos/build y las suites Core 518/518,
  persistencia 162/162 unitarias, web 83/83, API 133/133 y worker 608/608;
  Playwright 7/7; `ci:verify quality`; PostgreSQL
  persistencia 203/203 y worker 1/1 sobre PostgreSQL 19 efímero; LAB-01 y LAB-04
  completos; Lighthouse móvil/escritorio 100 en Rendimiento, Accesibilidad y
  Buenas prácticas; `ci:verify audit` sin vulnerabilidades; Sonar Quality Gate
  PASSED. El módulo del polling cuenta con seis pruebas propias y sus pruebas de
  integración del portal pasaron en la suite completa.
- Las pruebas E2E y LAB-04 recorrieron solicitud, progreso, reintento sin recarga,
  estados por fase y publicación/persistencia del informe. LAB-04 usó la imagen web
  final `p4-20261129b` y los demás artefactos `p4-20261129`; LAB-01/LAB-04 limpiaron
  los recursos
  efímeros propios y no tocaron otros stacks.
- Esta salida cierra la extracción del transporte HTTP y la temporización del
  polling, no P4 completo. El controlador de ciclo de informe, presentadores por
  categoría, persistencia/orquestación y limpieza demostrada siguen pendientes.

#### Ejecución autorizada: extracción del contrato del portal (29-11-2026)

- Se separaron DTOs, constantes y validadores JSON del portal en
  `web/src/public-scan-portal/public-scan-contract.ts`; la UI los consume desde
  ese módulo. No se modificaron criterios ni resultados.
- La comparación con la versión previa confirmó que constantes, DTOs y cuerpos de
  validación son idénticos tras retirar los modificadores `export`.
- El contrato tiene pruebas independientes en entorno Node; los fixtures del
  informe se comparten con las pruebas del portal.
- Verificación local registrada: contrato 6/6, portal 54/54, suite web 65/65,
  comprobaciones de páginas y sello, typecheck, lint, build, LAB-04 integral y
  Quality Gate de Sonar aprobados.
- La primera Lighthouse ejecutada contra la imagen web disponible puntuó 100 en
  Rendimiento y Accesibilidad, pero 78 en Buenas prácticas porque el laboratorio
  anterior servía HTTP y fallaban `is-on-https` y `redirects-http`. El laboratorio
  ahora sirve el bundle de producción por HTTPS local con un certificado efímero
  con SAN; Chromium ignora solo el error de confianza de la huella SPKI de ese
  certificado y conserva activas las comprobaciones HTTPS. Sus pruebas unitarias
  de Lighthouse y del servidor estático pasan 10/10.
- `quality:check` completo pasó (lint, tipos, tests y build); Quality Gate de Sonar
  pasó. El análisis mantiene los avisos de baseline: 12 rutas LCOV no resueltas,
  ausencia de SCM en el contexto Docker y Node 26 no LTS para el escáner.
- El target `development-security-lighthouse` usa la imagen Playwright ya fijada
  por el proyecto y copia el bundle producido en Alpine; así Chromium no necesita
  reconstruir dependencias nativas con otra libc. Lighthouse completa móvil y
  escritorio con 100 en Rendimiento, Accesibilidad y Buenas prácticas (SEO 60,
  informativo). La red del contenedor es `none` y el informe no muestra solicitudes
  a orígenes externos.
- El preflight local completo, `quality:check`, `ci:verify quality` y SonarQube
  pasan en este árbol. `ci:verify quality` incluye la compilación y ejecución
  real del sandbox Docker: lifecycle del coordinador, rechazo de observaciones
  vacías, contenedor executor sin red/ruta por defecto/capacidades/socket Docker,
  broker por socket privado y limpieza de sus recursos. Sonar devolvió
  `QUALITY GATE STATUS: PASSED`.
- La primera ejecución del gate dentro de un contenedor sin Docker CLI/socket
  terminó en `docker_required`. Se preparó el host con la versión de pnpm fijada
  por el repositorio y dependencias recuperadas de caché local; no hubo descargas.
  La repetición completa desde el host con Docker Desktop terminó con código 0.
- `ci:verify postgres` pasó contra la imagen PostgreSQL 19 de CI en un contenedor
  efímero publicado solo en loopback; persistencia 202/202 y worker 1/1. El
  contenedor se eliminó al terminar. `ci:verify audit` también pasó; pnpm no
  encontró vulnerabilidades.
- No se ha hecho push, CI remoto ni deploy.

#### Ejecución completada: controlador de solicitud y reintento

Este corte ya quedó integrado y verificado; sus resultados y la corrección de
readiness que le siguió están registrados más abajo. No vuelve a estar pendiente.

### P5. Clientes configurables y autoauditoría real

- Diseñar registro de cliente/capacidades: dominio y alias autorizados, endpoints,
  scopes, issuer/audience, claves, revocación, frescura y presupuestos.
- Entregar primero prompt contractual autónomo para otros repositorios: rutas,
  payloads/estados, firmas, scopes, límites, permisos y pruebas. Decidir el transporte
  y compatibilidad antes de escribir adaptador o gateway; no elegir push/pull implícitamente.
- Sustituir decisiones por hostname en contratos, SQL, worker, API y UI por
  identidades y capacidades verificadas. No convertir las allowlists de seguridad
  en acceso universal; configurar autorización explícita por cliente.
- Cliente sintético con identidad nueva se incorpora sin editar evaluadores,
  validadores, frontend ni migraciones por hostname. Probar aislamiento entre clientes.
- DesarrolloSeguro se enrola y entrega evidencia por el mismo contrato que los
  demás; el registro especial actual no demuestra autoauditoría equivalente.

Salida: alta de cliente solo por mecanismo/configuración documentados; autoauditoría
con evidencia propia verificable. No se cambia ni despliega Grumphya en esta tarea.

### P6. Sonar y deuda restante hasta cierre

Sonar se repite durante P2–P5, no se aplaza todo a esta fase. Ordenar vulnerabilidades,
bugs, hotspots revisados, complejidad, duplicación y mantenibilidad. Corregir por
responsabilidad; no aplicar cambios automáticos masivos ni añadir exclusiones,
supresiones o cambiar el periodo de código nuevo para conseguir verde.

Salida: todos los hallazgos de la baseline y posteriores corregidos o, únicamente
si corresponde, falsos positivos/no aplicables justificados con evidencia revisable;
sin deuda aceptada silenciosamente. Hotspots revisados, gate aprobado, alcance del
análisis documentado. Scripts/infra/páginas fuera de Sonar se cubren con los análisis
compatibles existentes; Sonar no se presenta como prueba de corrección funcional.

### P7. Entrega y promoción controladas

- Entorno reproducible y bootstrap que comprueba versiones/herramientas/hook real;
  documentar qué significan dotese/decopu y mapearlos a comandos versionados.
- Gates locales y remotos comparten comandos; el remoto no depende de hooks locales.
- Construir una vez por SHA y promover exactamente los digests probados. Resolver
  carga/transporte/registro de imágenes con requisitos de dependencia y privacidad.
- Prueba previa al tráfico con roles, migraciones y runtime reales; compatibilidad
  de esquema y rollback comprobados. Retener artefacto anterior y datos.
- Smoke posterior con navegador sobre el artefacto servido; fallo detiene promoción
  o revierte cuando sea compatible. Live externos como supervisión complementaria,
  con fallos de terceros identificados, no dependencia única de entrega.

Salida: registro de release con SHA/digests, suites, Sonar, Lighthouse, despliegue,
smoke y rollback. Un fallo identifica su etapa sin reconstrucción forense inicial.

## Matriz mínima de pruebas

Escenarios con hostnames variables, sin condiciones por nombre:

| Grupo | Comportamientos |
| --- | --- |
| Solicitud | URL nueva, informe vigente/caducado, dos rutas/query, concurrencia, rate limit, retry, recarga y cancelación |
| Cookies | Cero, solo técnicas verificadas, desconocidas, seguimiento inicial, rechazo eficaz/ineficaz, aceptación, recarga, proveedor inactivo/activo |
| Privacidad parcial | Cookies completas con storage incompleto, fallo tardío, política inaccesible, proveedor lento, presupuestos agotados |
| Rendimiento | Ambos perfiles completos, falta una métrica, perfil caído, recurso externo lento/bloqueado, HTML pesado, error Chromium |
| Transporte | HTTPS, redirecciones autorizadas, alias, DNS/TLS/HTTP fallidos, SSRF/rebinding, credenciales y redirección a destino privado rechazadas |
| Persistencia | Roles reales, ida/vuelta, migración limpia y desde versión anterior, histórico requerido, caída/reanudación, idempotencia |
| Cliente | Identidad nueva, scopes, firma, expiración/replay, revocación, capacidad ausente, aislamiento y autoauditoría |
| Interfaz | Cargado/vacío/error/parcial, cookies y métricas visibles, retry real, foco/teclado, móvil/escritorio, ambos temas |

Unitarias para políticas puras; contratos para fronteras; integración para SQL/runtime;
E2E reales para recorridos críticos. Evitar repetir toda la matriz en cada nivel.
Umbrales de cobertura se fijan tras baseline por módulos críticos y ramas; no se
confunde porcentaje con calidad. Lighthouse mantiene >=96 en Rendimiento,
Accesibilidad y Buenas prácticas para ambos perfiles; SEO según excepción vigente.
Probar estados de informe además de entrada vacía, guardando resultados por SHA.

## Aprobación y ejecución

Esta propuesta no es un único goal de reescritura. La aprobación recibida autoriza
ejecutar P0 y P1; cada paquete mantiene entregables, revisión y criterios de salida.
Los contratos de P3/P5 y cualquier cambio de semántica del informe se someten a la
decisión del usuario. No se promete ausencia absoluta de regresiones: el cierre
exige evidencia repetible de los comportamientos acordados y una recuperación
verificada ante fallo.

## Registro de ejecución

### P0 · completada · SHA `2e1555929b77af0eb160027cc0a609b2b8d727f0`

- Escaneo local de SonarQube completado el 27-11-2026 a las 21:25, hora de Madrid;
  servidor `26.10.0.133078`, estado `UP`.
- Quality Gate aprobado: 80,5 % de cobertura nueva, 1,64 % de duplicación nueva y
  cero infracciones nuevas. Consulta: cero issues y cero hotspots pendientes de
  revisión. Medidas del proyecto: 80,8 % de cobertura y 2,4 % de duplicación.
- Suite de cobertura: 1.422 pruebas ejecutadas y 191 omitidas; 190 omitidas son de
  persistencia. El gate no sustituye la integración PostgreSQL.
- El análisis indexó 372 archivos y solo cubre `apps/desarrollo-seguro`; no cubre
  scripts de raíz, CI, Docker ni documentación. No se presenta el cero de issues
  como auditoría completa del repositorio.
- Hooks: Git no tiene `core.hooksPath` configurado en este checkout. Aunque existe
  `.husky/pre-commit`, no se activa aquí; `.husky/pre-push` solo revisa migraciones.
- Matriz de alcance y gaps: CI tiene smoke de componentes, pero Playwright intercepta
  la API y el smoke público contempla solo los dos casos configurados. No hay aún
  recorrido integral de un hostname nuevo hasta el informe visible.

### P1 · laboratorio integrado y correlación por job verificados localmente

- La reproducción inicial aislada del retry mostró que el click no enviaba una
  segunda solicitud. El fix conserva la autorización para la misma URL y ahora
  reenvía la solicitud, recibe admisión, muestra progreso y actualiza el informe
  sin recarga; E2E y LAB-04 lo verifican.
- El recorrido de laboratorio API → cola → worker → runtime → PostgreSQL → navegador
  pasa en Docker local con artefactos de producción. La primera ejecución falla de
  forma controlada; al reintentar, la UI envía una nueva solicitud y muestra el
  informe sin recargar. La prueba usa una URL sintética con ruta y query nuevas.
  Reutiliza composición y artefactos productivos con overrides, secretos, redes y
  recursos efímeros aislados; no conecta ni modifica servicios productivos.
- P1 reutilizará las interfaces inyectables existentes en
  `transport-v1-network-observer.ts` y `privacy-egress-proxy.ts`, con adaptadores de prueba en fronteras
  aisladas. LAB-02 ya incluye fixture HTTPS sintético por corrida, TLS/SNI y Host
  exactos, query preservada, cookie de consentimiento, recurso demorado y puerto HTTP
  opcional. LAB-03 ya incluye adaptadores exclusivos de laboratorio que resuelven un
  hostname sintético y conectan solo con el fixture interno. No se ha debilitado SSRF
  ni alterado configuración productiva.
- Los contratos fixture y adaptadores pasan sus pruebas locales. LAB-01 pasa en
  Docker local: red interna, PostgreSQL con TLS, 75 migraciones reales y API de
  producción saludable; no publica puertos y limpia los recursos de la corrida.
  LAB-04 pasa con artefactos construidos del árbol actual: retry, persistencia del
  informe, aviso con enlace a política, tres fases completas para rechazo/aceptación,
  conteos de cookie de fixture 1→0→1 al rechazar y recargar y métricas numéricas de
  móvil/escritorio. El test de Rendimiento exige FCP, LCP, CLS, TBT, TTFB, bytes y
  score por perfil. El intento fallido confirmó además persistencia de los códigos
  de diagnóstico PostgreSQL permitidos. CI incluye LAB-01 y ahora ejecuta LAB-04
  con artefactos del mismo SHA; deploy permanece condicionado a todos los gates.
- Se añadió el shim test-only de Docker, con pruebas de etiquetas, argumentos y
  scope exacto, junto con targets para construir por corrida broker, proxy y browser
  sobre sus imágenes productivas. El helper verifica cert SAN y ausencia de clave
  privada, y ejecuta smoke de configuración con `--network none`. Contratos y capas
  de imágenes pasan localmente; el workflow de CI construye estas capas y corre
  LAB-04 sobre los artefactos del SHA que va a evaluar.
- El laboratorio ha probado carga completa en Privacidad y Rendimiento. Los tests
  unitarios y PostgreSQL cubren carga parcial y los diagnósticos permitidos; las
  comprobaciones con dominios ajenos son contraste adicional, no el único gate.
- El primer run del PR #95 (`46180282658`) falló en LAB-04 y el `trap` borraba el
  log capturado del navegador antes de publicarlo. LAB-04 ahora conserva hasta 120
  líneas de ese runner y adjunta la respuesta completa de admisión al diagnóstico.
  La reproducción con imágenes recién construidas del checkout pasó localmente;
  el gate de Actions debe volver a confirmar el recorrido en Linux.
- No se instalaron dependencias; los adaptadores son de prueba y no forman parte de
  los entrypoints de producto.

### P2 · correcciones adelantadas · verificación local

- (a) Retry: conserva autorización solo para el mismo hostname y URL; el botón
  vuelve a enviar la solicitud, recibe admisión y muestra progreso sin recargar.
  E2E comprueba segundo POST, estado en progreso, desaparición del botón y CSS.
- (b) Privacidad: cada fase captura su propio fallo; una fase tardía falla sin
  descartar inventarios previos. El estado global pasa a parcial si falla una visita
  de política encontrada. Tests comprueban conservación y que valores de cookies no
  se persisten.
- (c/d) Rendimiento: métricas numéricas disponibles y diagnósticos por perfil se
  conservan en perfiles parciales y sobreviven la normalización de ingesta.
- Verificaciones locales: `ci:verify quality` aprobado; E2E 7/7; Lighthouse mobile
  y desktop 100 en Rendimiento, Accesibilidad y Buenas prácticas (SEO 60 informativo);
  LAB-01 y LAB-04 pasaron con imágenes de producción construidas del árbol actual;
  PostgreSQL 200 tests de persistencia y 1 de worker aprobados; análisis Sonar Quality
  Gate aprobado. La consulta Sonar posterior al análisis muestra 87 issues históricos
  cerrados y cero abiertos; el quality gate está aprobado. La salida aún advierte rutas
  LCOV sin resolver y falta de blame en cambios sin commit, que deben revisarse después
  de subirlos. El workflow remoto sigue siendo la última puerta antes del deploy.
- PostgreSQL detectó que la migración 074 reintroducía el fallo de no borrar
  `target_url` al pasar `ds_fail_scan` a estado terminal. La migración se corrigió y
  las pruebas verifican el borrado. La correlación terminal ya usa el UUID aleatorio
  del job en memoria: no requiere hash ni retiene la URL. Se añadieron `trigger` y
  `job_id` a los grants mínimos de lectura; la integración ejecutada como `ds_api`
  pasa.
- Los fixes de retry, privacidad, rendimiento y correlación de fallo del P2 están
  completados localmente. Un fallo técnico del job completo es el único que muestra
  mensaje genérico y retry. Los incumplimientos, criterios
  incompletos y estados desconocidos siguen en el informe, nunca se convierten en ese
  error. La recuperación general de leases/jobs huérfanos sigue siendo trabajo
  diferido; el workflow remoto y la inspección de imágenes bloquean la promoción.
- Revalidación del árbol actual el 28-11-2026: `pnpm ci:verify quality` pasó al
  habilitar loopback para las pruebas HTTP; `pnpm ci:verify postgres` pasó con
  PostgreSQL efímero (200 pruebas de persistencia y 1 de worker); LAB-04 pasó con
  UI, API, worker, runtime, PostgreSQL, fases de cookies y perfiles de rendimiento;
  Lighthouse obtuvo 100 en Rendimiento, Accesibilidad y Buenas prácticas en ambos
  perfiles (SEO 60 informativo); SonarQube local quedó en Quality Gate `PASSED`.
  `pnpm ci:verify audit` no terminó porque este entorno no resolvió DNS para
  `registry.npmjs.org`. La solicitud de repetirla con acceso externo fue rechazada
  por revisión automática porque transmitiría el árbol de dependencias; no se intentó
  eludir ese rechazo. Por tanto, no hubo push ni deploy. La resolución DNS de
  `desarrolloseguro.org` y el host del navegador tampoco estuvieron disponibles para
  comprobar una ejecución nueva de IKEA o MediaMarkt.

### Verificación de integración y despliegue · 29-11-2026

- PR #99 quedó integrado en `main` mediante squash, commit
  `095d6d5c2f3608b9e1d5eeece6cc5839bd3919ca`. El CI del PR (`46201249131`) y el
  CI de `main` (`46201760505`) finalizaron correctamente.
- El deploy autorizado (`46202164159`) terminó correctamente. Las comprobaciones
  post-deploy pasaron: health, redirección canónica `www`, smoke de solo lectura
  contra Grumphya y comprobaciones del informe del propio DesarrolloSeguro. No se
  modificó ni desplegó Grumphya.
- La revisión del worktree confirmó que su árbol coincide con `origin/main`; el
  SHA local `531c7f5131ce546b1429825b9fa43d69dcf77b13` difiere por el squash, no por
  contenido. Esta entrada separa el estado del CI, el deploy y las comprobaciones
  posteriores; no afirma que el origen del antiguo error `No such container` haya
  quedado identificado.
- El intento Sonar anterior usó un nombre DNS incorrecto y falló antes de conectar;
  el runner se repitió con el alias interno correcto. La cobertura y el análisis
  terminaron, y el servidor devolvió `QUALITY GATE STATUS: PASSED` para el árbol
  actual. El resultado se distingue del Quality Gate histórico del día anterior.

### Siguiente corte P4 · controlador de solicitud y reintento · 29-11-2026

- Se extrajo de `public-scan-portal.tsx` la coordinación de autorización temporal,
  deduplicación y envío/reintento a
  `public-scan-request-controller.ts`. React mantiene la presentación, anuncios,
  estados y navegación. No cambian el contrato HTTP, el informe ni sus criterios.
- La especificación vigente es
  [`public-scan-request-controller.md`](public-scan-request-controller.md);
  las pruebas cubren guardas, deduplicación, reintento limitado a la URL exacta,
  liberación tras error y descarte de respuestas obsoletas.
- Validación local completa: pruebas enfocadas y suite web; E2E 7/7; `ci:verify
  quality`; auditoría de dependencias; PostgreSQL aislado (203 pruebas de
  persistencia y 1 de worker); LAB-04 con imagen construida del árbol actual;
  SonarQube Quality Gate `PASSED`; Lighthouse con 100 en Rendimiento,
  Accesibilidad y Buenas prácticas, móvil y escritorio (SEO 60 informativo).
- La PR #105 se integró en `main` mediante squash como `9ab872e16567e00b55796d4b4705e2faa04e5bfd`. Sus gates de PR (#726) pasaron; el CI posterior de `main` (#727) falló en LAB-04 antes de registrar el primer job sintético y mientras la web seguía `health: starting`. No se desplegó.
- LAB-04 se reprodujo localmente con las mismas imágenes y completó el recorrido. La diferencia confirmó una carrera de disponibilidad, no una razón para relajar el gate. La especificación y su resolución constan en [`lab04-web-readiness.md`](lab04-web-readiness.md) y en el registro de ejecución siguiente.

### Corrección de readiness de LAB-04 · 29-11-2026

- `docker compose up --detach` retornaba con la UI en `health: starting`; Chromium
  podía navegar antes de que el servidor web estuviera listo. LAB-04 ahora espera
  el healthcheck de `development-security-web` (máximo 60 s) antes de iniciar
  Chromium. Ante fallo, los diagnósticos añaden estado/código/OOM del contenedor,
  o indican que no llegó a crearse, sin incluir URL ni contenido.
- Contrato del runner: 8/8. LAB-04 con imágenes locales: recorrido completo,
  reintento, informe persistido, las tres fases de cookies y rendimiento aprobado.
  `ci:verify quality`, auditoría de dependencias, PostgreSQL aislado (203 + 1),
  Playwright (7/7), Lighthouse (100 en Rendimiento/Accesibilidad/Buenas prácticas
  en móvil y escritorio) y SonarQube `PASSED` también pasan localmente.
- La PR #106 se integró en `main` como `5a8ad45943d6d1baff58f1476ea7a5552dc2c4dd`;
  los gates del PR pasaron en CI #46299731414 y el CI de `main` #46300333765 también
  terminó verde. El workflow manual #46301128889 desplegó DesarrolloSeguro y pasó
  las comprobaciones post-deploy de salud, redirect canónico, scan de Grumphya y
  autoauditoría de DesarrolloSeguro. No se modificó Grumphya.

### Siguiente corte P4 · presentador de hallazgos legales de cookies · 29-11-2026

- Se separó la representación de `LegalCookieFinding[]` de
  `public-scan-portal.tsx` en `legal-cookie-findings-section.tsx`. La vista recibe
  los hallazgos ya evaluados y conserva el texto, fuentes, hechos, clases y marcado;
  no altera reglas jurídicas, evidencia, puntuación ni el contrato del informe.
- Contrato y alcance: [`legal-cookie-findings-presenter.md`](legal-cookie-findings-presenter.md).
  Pruebas independientes cubren preceptos y enlaces oficiales, autoridad, máximo,
  fases observadas, y atribución corroborada frente a solicitudes bloqueadas.
- Validación local registrada: pruebas enfocadas e integración del portal (56/56),
  suite web (93/93), TypeScript, lint, `ci:verify quality`, PostgreSQL aislado
  (203 pruebas de persistencia y 1 de worker), Playwright (7/7), LAB-01, LAB-04,
  smoke de API de producción, Chromium aislado y Lighthouse (100 en Rendimiento,
  Accesibilidad y Buenas prácticas en móvil y escritorio; SEO 60 informativo).
  SonarQube local devolvió Quality Gate `OK`, cobertura nueva sobre el umbral del
  80 %, duplicación bajo el umbral del 3 % y cero nuevas violaciones.
- `ci:verify audit` no pudo consultar `registry.npmjs.org` por un fallo DNS local.
  Este corte no modifica manifiestos ni lockfile; el job de auditoría de dependencias
  del workflow de `main` sobre la base exacta `5a8ad45` terminó correctamente. La
  auditoría remota de la rama sigue siendo gate obligatorio antes de integrar.

### Siguiente corte P4 · presentador del inventario de cookies por fases · 29-11-2026

- Se extrajo `PrivacyCookieAuditSection` de `public-scan-portal.tsx` a un módulo
  independiente. La representación de primera visita, rechazo y aceptación mantiene
  el orden, texto, recuentos, fuentes y marcado; no altera criterios, reglas,
  catálogo, API, persistencia ni estilos.
- Contrato: [`privacy-cookie-audit-presenter.md`](privacy-cookie-audit-presenter.md).
  Las pruebas propias cubren los tres flujos, coincidencias y cookies sin clasificar,
  fuentes oficiales, fases no capturadas, inventarios incompletos y listados
  truncados. Sonar registra cobertura de líneas del 100 % para los dos presentadores
  de cookies.
- Verificación local: módulo 2/2; portal integrado 54/54; suite web 95/95;
  `ci:verify quality` completa; Playwright 7/7; Lighthouse móvil y escritorio 100 en
  Rendimiento, Accesibilidad y Buenas prácticas (SEO 60 informativo); Sonar Quality
  Gate `OK`, cobertura nueva sobre 80 %, duplicación bajo 3 % y cero nuevas
  violaciones. La primera repetición de la puerta local necesitó loopback permitido
  para las pruebas HTTP del API (`EPERM` dentro del sandbox); con ese permiso pasó.
- No se cambiaron manifiestos ni lockfile. La auditoría de dependencias de la PR y los
  demás gates remotos deben finalizar antes de integrar. No se hará deploy durante
  esta fase de estabilización.
- La PR #108 terminó CI #733 con auditoría de dependencias, calidad, PostgreSQL,
  Playwright/Lighthouse y construcción/smoke/Trivy de imágenes en verde. El deploy
  quedó omitido según el plan. Integración squash en `main`: `cce430e`.

### Siguiente corte P4 · presentador del acceso inicial a información legal · 29-11-2026

- Se extrajo `FirstEntryPolicyAccessSection` de `public-scan-portal.tsx` a un módulo
  independiente. Conserva sus textos, estados, ubicación y acceso al enlace, y la
  evidencia de visita al documento; no decide reglas ni modifica evaluación.
- Contrato: [`first-entry-policy-access-presenter.md`](first-entry-policy-access-presenter.md).
  Pruebas propias cubren consentimiento sin enlace, aviso de privacidad sin
  consentimiento y evidencia técnica incompleta, incluidos inventarios de la visita
  al documento sin valores de cookies.
- Verificación parcial actual: módulo 3/3 e integración del portal 54/54. Falta
  ejecutar la puerta local completa, Sonar y los gates remotos antes de integrar.
- No se cambian criterios, conclusiones, textos, estilos, API, persistencia ni
  dependencias. No se hará deploy durante esta fase de estabilización.
- La PR #109 terminó CI #735 con auditoría, calidad, PostgreSQL,
  Playwright/Lighthouse y construcción/smoke/Trivy de imágenes en verde. El deploy
  quedó omitido. Integración squash en `main`: `554cdb5`.

### Siguiente corte P4 · presentador de comparación de servicios externos · 29-11-2026

- Se definió extraer `PublicServiceComparisonSection` con sus textos auxiliares a
  un presentador autónomo. Representará observaciones, declaraciones, documentos
  del proveedor, dominios sin atribución y contradicciones legales ya evaluadas.
- Contrato: [`public-service-comparison-presenter.md`](public-service-comparison-presenter.md).
- No altera el catálogo, adquisición, conclusiones jurídicas, sanciones,
  puntuación, API, persistencia, enlaces, clases ni textos.
- La definición de tests cubrirá estados del resumen, atribución de servicios,
  documentación no comparable/no localizada/no disponible, evidencia de una
  infracción acreditada y modo incrustado. Falta implementación y ejecución de
  todas las puertas locales, Sonar y CI remoto.

#### Ejecución completada: presentador de comparación de servicios externos

- Implementación actual: módulo independiente más pruebas directas de observaciones
  desconocidas, dominios sin atribuir, contradicciones legales, fuentes y sanción,
  estados documentales y modo incrustado.
- La revisión independiente detectó dos estados del resumen sin cobertura directa;
  se añadieron pruebas para política pública no localizada y el resumen aprobado
  predeterminado. El módulo queda con cinco pruebas directas.
- Verificación local: `ci:verify quality` completo, Playwright 7/7, PostgreSQL
  aislado (203 pruebas de persistencia y 1 de worker), Lighthouse 100 en Rendimiento,
  Accesibilidad y Buenas prácticas en móvil y escritorio (SEO 60 informativo), y
  auditoría de dependencias sin vulnerabilidades. Una primera ejecución de quality
  falló solo porque el sandbox denegó `localhost` (`EPERM`); repetida con acceso
  autorizado al laboratorio terminó correctamente. Cobertura completa terminó con
  69,72 % de líneas agregadas del monorepo. Sonar local sobre el commit `5ea3e0c`
  terminó con Quality Gate `PASSED`; mantiene los avisos ya conocidos de 12 rutas
  LCOV no resueltas y Node 26 no LTS para el escáner. La PR #110 pasó todos sus
  gates (calidad, PostgreSQL, Playwright, auditoría e imágenes); el deploy quedó
  omitido. Se integró como `f3e34adfb8aef803939a48246a631bbed45a0d2f` y el CI
  posterior de `main` #46312874960 pasó. Este análisis no cierra la auditoría P6.

### Siguiente corte P4 · transparencia de procesadores · 29-11-2026

- La especificación es
  [`processor-transparency-presenter.md`](processor-transparency-presenter.md).
  Se extrae la presentación y agrupación de proveedores/productos conservando las
  declaraciones, propósitos, políticas y comparación ya recibidas.
- La prueba directa encontró claves React duplicadas para productos del mismo
  proveedor; se usan claves internas únicas por fila. No cambian textos ni resultados.
- Verificación local: módulo 7/7 y portal 54/54; `ci:verify quality`; Playwright
  7/7; PostgreSQL aislado 203/203 de persistencia y 1/1 de worker; auditoría de
  dependencias limpia; Lighthouse móvil/escritorio 100 en Rendimiento, Accesibilidad
  y Buenas prácticas (SEO 60 informativo). Cobertura agregada del monorepo: 69,72 %.
  Sonar local terminó con Quality Gate `PASSED`; conserva el aviso conocido de
  Node 26 no LTS. PR #111 pasó calidad, Playwright, PostgreSQL, auditoría e imágenes,
  y se integró como `fac3757293974a970d5597a3d4ce4200283b86f4`. La CI posterior de
  `main` #46314456130 pasó; este resultado no cierra la auditoría de deuda de P6.

### Ejecución P4 · historial público de informes · 29-11-2026

- Se extrajo `PublicReportHistorySection` del portal a un módulo propio; el formato
  común de fechas quedó en `public-date-format.ts`.
- Mantiene orden y contenido, el marcador del informe actual, el enlace con ID
  codificado, las etiquetas, la zona horaria de Madrid y el texto alternativo para
  fechas inválidas. No modifica consulta, API, persistencia, contratos ni criterios.
- Pruebas directas del presentador y formateador, junto con la suite integrada del
  portal: 59/59. `ci:verify quality`, Playwright 7/7, auditoría de dependencias,
  PostgreSQL aislado (persistencia 203/203 y worker 1/1), smoke de API y LAB-01
  pasaron. LAB-04 recorrió retry, fases de cookies, perfiles de rendimiento y
  persistencia del informe con imágenes de este árbol. Lighthouse móvil y escritorio:
  100 en Rendimiento, Accesibilidad y Buenas prácticas (SEO 60 informativo).
- Sonar local analizó 420 archivos de seis lenguajes con LCOV del mismo SHA y pasó
  Quality Gate; mantiene el aviso de Node 26 no LTS. PR #112 pasó sus cinco gates
  (calidad, Playwright/Lighthouse, PostgreSQL, auditoría y build/smoke de imagen);
  se integró en `main` como `73e34e2653e3119e1ecfb2c4183a038b78ea32b5`. La CI posterior
  #46317762823 pasó todos sus gates; deploy omitido. No se hace deploy durante P4.

### Siguiente corte P4 · fallback de transparencia de políticas · 29-11-2026

- Contrato en [`public-policy-transparency-presenter.md`](public-policy-transparency-presenter.md).
- Extrae el bloque que aparece cuando hay evaluación de política pública, pero no
  comparación detallada de servicios. Conserva los ocho textos exactos, encabezado,
  nota, clase, ubicación y prioridad de la comparación.
- Mantiene el helper disponible para el detalle de la categoría y no cambia datos,
  evaluación ni puntuaciones.
- Verificación local: presentador (9/9), portal (54/54 enfocados; 124/124 suite web),
  lint/tipos/build y `ci:verify quality` pasan; monorepo 1.545/1.545 pruebas,
  Playwright 7/7, PostgreSQL aislado 203/203 + 1/1, LAB-04 recorrió solicitud,
  retry, cookies, rendimiento y persistencia, Lighthouse móvil/escritorio 100 en
  Rendimiento, Accesibilidad y Buenas prácticas (SEO 60 informativo). Audit de
  dependencias sin vulnerabilidades conocidas.
- Sonar del SHA de este corte, PR, gates remotos, integración y CI posterior de
  `main` pendientes. El primer análisis Sonar sobre el código funcional terminó
  con Quality Gate `PASSED` (423 archivos, seis lenguajes; 331/331 archivos
  TypeScript analizados). Tras actualizar este registro, Sonar se repetirá sobre
  el SHA final antes del push. No se hace deploy durante P4.

#### Cierre del corte P4 · fallback de transparencia de políticas · 30-11-2026

- PR #113 se integró en `main` como `dd3f2e3ab06dbc90310df14aa21b2c08c85d7667`.
  La ejecución posterior de `main` #46321139657 pasó calidad, Playwright con
  Lighthouse, PostgreSQL, auditoría de dependencias y construcción/análisis de
  imágenes. El deploy quedó omitido según la regla de P4.

#### Ejecución completada P4 · indicador de puntuación por categoría · 30-11-2026

- El contrato está en [`category-score-ring-presenter.md`](category-score-ring-presenter.md).
- El presentador recibe valores ya calculados. El ensamblador del informe conserva
  el cálculo de puntuación y cobertura; no se cambian umbrales, atributos,
  accesibilidad ni criterios. `useRevealOnView` pasa a un hook compartido probado
  por separado, sin alterar su umbral o ciclo de vida.
- Verificación local completa: componente/hook 10/10; portal 54/54; calidad del
  monorepo 1.555/1.555, lint, tipos, build y sandbox; E2E 7/7; PostgreSQL
  persistencia 203/203 y worker 1/1; auditoría de dependencias sin vulnerabilidades;
  Lighthouse móvil/escritorio 100 en Rendimiento, Accesibilidad y Buenas prácticas
  (SEO 60 informativo); LAB-01 y LAB-04 pasaron con artefactos del mismo SHA.
- Sonar local analizó 427 archivos (335/335 TypeScript fuente), leyó el blame del
  commit y terminó con Quality Gate `PASSED`. SHA
  `006127f2ff36b890f591e8cbc35de61b8671f7d2`.
- PR #114 se integró como `64296227651af45311cd35189b445e1a6b0af48b`.
  CI del PR y CI posterior de `main` (#46326896754) pasaron auditoría, calidad,
  navegador/Lighthouse, PostgreSQL, laboratorio y escaneo de imágenes. Deploy
  omitido durante P4.

#### Ejecución P4 · contenedor del diálogo de detalle · 30-11-2026

- Desde el SHA integrado `64296227651af45311cd35189b445e1a6b0af48b` se separó
  el comportamiento accesible común del diálogo (foco, Escape, clic en fondo,
  scroll y restauración al cerrar) en `category-details-dialog.tsx`.
- El portal conserva los textos, estados, criterios, evidencias y resultados
  renderizados dentro del detalle. El módulo no importa reglas de auditoría ni
  contratos legales.
- Contrato previo: `agentic-guidelines/desarrollo-seguro/category-details-dialog.md`.
- Prueba aislada 2/2 y suite de portal 54/54 pasaron localmente después de
  compilar Core. `pnpm ci:verify quality` pasó: Core 518/518, Persistencia
  162/162 (198 omitidas por requerir PostgreSQL), Web 136/136, API 133/133 y
  Worker 608/608 (1 omitida); lint, tipos, build y sandbox también pasaron.
- E2E 7/7; Lighthouse móvil y escritorio: Rendimiento, Accesibilidad y Buenas
  prácticas 100/100; SEO 60 informativo. Auditoría de dependencias sin
  vulnerabilidades conocidas. PostgreSQL aislado: Persistencia 203/203 y Worker
  1/1.
- LAB-01 pasó migraciones y health check de API. LAB-04 pasó solicitud, fallo
  esperado, retry HTTP 202, informe persistido y renderizado, evidencia de cookies
  por fase y ambos perfiles de rendimiento. Cleanup confirmó la retirada de los
  recursos efímeros de la corrida.
- Sonar local analizó 429 archivos (337 TypeScript), leyó el blame del SHA
  `27bf118831e6602b82e7c5237a61e696c8ce873f` y terminó `Quality Gate: PASSED`.
  Reportó 12 rutas LCOV sin resolver en los archivos de cobertura existentes y
  recomendó Node LTS para el analizador; no afectó al gate.
- PR #115 pasó CI e integró el corte en `main` como
  `3c7d5795e0a168b008ff798e9672517d64f9828c`; la CI posterior de `main` #750
  pasó todos los gates. Deploy omitido durante P4.

### Siguiente corte P4 · presentador de valoración global · 30-11-2026

- Contrato previo: `agentic-guidelines/desarrollo-seguro/global-score-ring-presenter.md`.
- `GlobalScoreRing` se trasladó a `global-score-ring.tsx`; mantiene intactos el
  SVG, clases, banda, animación, estados y etiquetas. Recibe únicamente la nota y
  el estado global existentes. El portal conserva las reglas y el cálculo.
- Prueba aislada 4/4 y suite portal 54/54 pasan tras compilar Core.
- `pnpm ci:verify quality` pasó: Core 518/518, Persistencia 162/162 (198
  omitidas por requerir PostgreSQL), Web 140/140, API 133/133 y Worker 608/608
  (1 omitida); lint, tipos, build y sandbox también pasaron.
- E2E 7/7; Lighthouse móvil y escritorio: Rendimiento, Accesibilidad y Buenas
  prácticas 100/100; SEO 60 informativo. Auditoría de dependencias sin
  vulnerabilidades conocidas.
- Cobertura LCOV completa generada. Sonar local analizó 431 archivos (339
  TypeScript), leyó el blame del SHA `86d86f3c131734a319da372ad8cfc75152df63ac`
  y terminó `Quality Gate: PASSED`.
- PR #116 pasó todos los gates y se integró en `main` como
  `7fdee85431bae1fc291a8d8acb8109fb6cfe63ec`; la CI posterior de `main` #752
  también pasó. Deploy omitido durante P4.

### Trazas por etapa del runner Chromium de LAB-04 - 30-11-2026

- El PR #114 pasó calidad, auditoría, pruebas de navegador, PostgreSQL y los
  análisis de Sonar en el SHA `c4de1622347312bf7f1b56df0934f2ad5e55f114`, pero
  su CI de rama falló en LAB-04 al intentar leer un contenedor UI que ya no
  existía. El log del runner estaba vacío; ese run no permite afirmar la causa.
- Se incorporan marcadores estructurados para inicio y final de Chromium,
  navegación, validación SSRF, solicitud inicial, reintento, polling y presentación
  del informe. Las fallas registran solo una etapa y un código normalizado; se
  eliminó el volcado de URL y texto visible de la página en los diagnósticos.
- LAB-04 se reconstruyó y se ejecutó localmente desde el árbol de trabajo: pasó
  solicitud inicial, retry HTTP 202, job `fresh`, persistencia, presentación,
  fases de cookies y perfiles de rendimiento. El contrato del runner pasa 9/9.
- `pnpm ci:verify quality` pasa con permisos de loopback; la primera ejecución
  dentro del sandbox falló solo porque el sandbox rechazó el bind HTTP con
  `EPERM`. `pnpm ci:verify audit` pasa con conectividad habilitada (sin
  vulnerabilidades conocidas). Repetición de CI del PR y origen del fallo remoto
  siguen pendientes; no se autoriza deploy durante P4.

#### Cierre de las trazas LAB-04 · 30-11-2026

- El PR #114 pasó CI completo y se integró en `main` como
  `64296227651af45311cd35189b445e1a6b0af48b`. El CI posterior de `main`
  (#46326896754) también terminó con todos los gates verdes y deploy omitido.
- El origen exacto del fallo anterior de LAB-04 no se ha determinado; la nueva
  instrumentación sí permite distinguir etapas en la próxima reproducción.

### Ejecución P4 · presentador de progreso del análisis · 30-11-2026

- Contrato previo: [`scan-progress-presenter.md`](scan-progress-presenter.md).
- Se extrajo `ScanProgress` a un componente independiente. El portal conserva la
  selección de fase; no se alteraron polling, estados, textos ni CSS. El componente
  no publica porcentaje porque el flujo no tiene una medida cuantitativa.
- Pruebas directas de las tres fases y pruebas del portal: 57/57; suite Web
  completa 143/143. `pnpm ci:verify quality` pasó con loopback autorizado: Core
  518/518, Persistencia 162/162 unitarias (198 PostgreSQL), Web 143/143, API
  133/133 y Worker 608/608 (1 omitida), lint, tipos, build y sandbox.
- Playwright 7/7; `pnpm ci:verify audit` sin vulnerabilidades conocidas;
  PostgreSQL aislado PostgreSQL 19: persistencia 203/203 y worker 1/1. Lighthouse
  móvil y escritorio: Rendimiento, Accesibilidad y Buenas prácticas 100/100; SEO
  60 informativo.
- LAB-01 pasó migraciones y health check de API. LAB-04 recorrió solicitud,
  primer fallo esperado, retry HTTP 202, job `fresh`, informe persistido y visible,
  evidencia de cookies por fase y ambos perfiles de rendimiento; cleanup confirmó
  retirada de los recursos efímeros.
- Sonar local analizó el commit de código `cc2177af65044c3a25965a843b220c2f458de7ca`
  con LCOV del mismo árbol: 432 archivos indexados, 341 TypeScript analizados y
  `QUALITY GATE STATUS: PASSED`. Conserva los avisos conocidos de 12 rutas LCOV
  no resueltas y Node 26 no LTS; ninguno bloquea el gate. El PR #117 se integró
  tras pasar todos los gates; el CI de `main` (#754, SHA
  `cb3c05bbeb64cf4e65fcb2ee3d798c8f54fedada`) también pasó. No se hace deploy
  durante P4.

### Ejecución P4 · gráficos de estados de evaluación beta · 30-11-2026

- Contrato previo: [`beta-evaluation-presenter.md`](beta-evaluation-presenter.md).
- Se extrajo la representación de los cuatro estados a
  `web/src/public-scan-portal/beta-evaluation-charts.tsx`. El portal conserva
  los conteos y estados; no se cambió su semántica ni la de «No aplica».
- Pruebas directas y del portal: 56/56; Web 145/145. `pnpm ci:verify quality`
  pasó con loopback autorizado: Core 518/518, Persistencia 162/162 unitarias
  (198 PostgreSQL), API 133/133, Worker 608/608 (1 omitida), lint, tipos, build,
  sandbox y contratos LAB.
- `pnpm ci:verify audit` sin vulnerabilidades conocidas; Playwright 7/7.
  Lighthouse móvil y escritorio: Rendimiento, Accesibilidad y Buenas prácticas
  100/100; SEO 60 informativo. PostgreSQL aislado, LAB-01, LAB-04 y Sonar
  completados: persistencia 203/203 y worker 1/1; LAB-01 pasó provisión,
  migraciones y health check; LAB-04 recorrió retry, `fresh`, informe persistido
  y visible, cookies por fase y perfiles de rendimiento, con limpieza de recursos.
  Sonar analizó el commit `5c597a0423aaae3aa7d642ae6cd3a07f1f46db85` con LCOV
  generado en el mismo árbol y dio `QUALITY GATE STATUS: PASSED`; mantiene las
  advertencias existentes de 12 rutas LCOV no resueltas y Node 26 no LTS. El PR
  #118 se integró como `e9eb3d6e0881b6bf71cc9fd464e35d6025c8d41b`; su CI (#755)
  pasó todos los gates con deploy omitido. El CI de `main` (#756) también pasó y
  omitió deploy. Un primer LAB-04 de `main` falló antes de crear el runner del
  navegador (`No such container`); la reproducción local y la repetición aislada
  del job pasaron. No se cambió código para ocultar ese fallo transitorio.
  No se hace deploy durante P4.

### Ejecución P4 · encabezado de evaluación del informe · 30-11-2026

- Especificación previa: [`report-evaluation-header.md`](report-evaluation-header.md).
- Extraer solamente la presentación del resultado global, el resumen de Ética y
  los niveles beta. El portal conserva notas, conteos, conclusión y decisiones;
  no se cambia la semántica del informe.
- Pruebas directas y del portal: 56/56; Web 147/147. `pnpm ci:verify quality`
  pasó con loopback: Core 518/518, Persistencia 162/162 unitarias (198 PostgreSQL),
  API 133/133, Worker 608/608 (1 omitida), lint, tipos, build y sandbox.
- `pnpm ci:verify audit` no encontró vulnerabilidades. Playwright 7/7; Lighthouse
  móvil y escritorio: Rendimiento, Accesibilidad y Buenas prácticas 100/100; SEO
  60 informativo. PostgreSQL 19 aislado: persistencia 203/203 y worker 1/1.
  LAB-01 pasó provisión, migraciones y health check; LAB-04 completó desde la UI
  solicitud, retry, informe persistido y visible, cookies por fase, rendimiento y
  limpieza de recursos.
- Sonar analizó el commit `3b2b7d962908687af2228ed3881142216bb1b28f` con cobertura
  LCOV del mismo árbol: `QUALITY GATE STATUS: PASSED`; permanecen las advertencias
  existentes de 12 rutas LCOV no resueltas y Node 26 no LTS. Listo para push y CI
  del PR; deploy omitido durante P4.
- PR #119 se fusionó como `cf3e2e4ad3bd50d99675882715a68fe550e358ce`. El CI del
  PR y el CI de `main` pasaron todos los jobs, incluido LAB-04 y Trivy. El job
  Deploy quedó omitido; no se desplegó durante P4.

#### Corrección del arranque de LAB-04 · 30-11-2026

- El CI de PR #119 reprodujo el fallo: el runner consultaba `.State.Running` y
  confundía el estado transitorio `created` de Docker con un contenedor muerto.
  La reproducción local confirmó el recorrido completo, por lo que se conserva
  el fallo como problema del gate y se corrige su detección.
- `lab-04-container-state.sh` distingue estados transitorios de `exited`, `dead`
  y `removing`. `wait_for_log` sigue esperando ante `created`/`running`; falla
  ante salida terminal o si Docker no creó el contenedor y el proceso `docker run`
  terminó. Los contratos prueban estas categorías directamente.
- Verificación local posterior al cambio: `pnpm ci:verify quality` pasó con
  loopback (Core 518/518, Persistencia 162/162 unitarias, Web 147/147, API
  133/133, Worker 608/608 más 17/17 contratos, lint, tipos, build y sandbox).
  LAB-04 completó dos ejecuciones consecutivas, incluido arranque del runner,
  retry, informe persistido y visible, cookies por fase, métricas de rendimiento
  y limpieza de recursos. La primera ejecución sin permisos elevados falló por
  `EPERM` al abrir loopback; no se contó como fallo del producto y `pnpm
  ci:verify quality` se repitió con permisos adecuados.
- Commit `656e494040035ed85dbae671be18e9e887016b08` se subió al PR #119. Todos
  los jobs de CI del PR pasaron: calidad, PostgreSQL, dependencia, Playwright,
  Lighthouse, imágenes, LAB-04 y Trivy. El deploy quedó omitido. CI de `main`
  sigue pendiente al abrir el siguiente corte.

### Ejecución P4 · tarjeta de evaluación por categoría · 30-11-2026

- Especificación previa: [`report-category-card.md`](report-category-card.md).
- Extraído `report-category-card.tsx` como componente de presentación compartido.
  El portal prepara la información y conserva las decisiones, etiquetas,
  puntuaciones y semántica del informe. La tarjeta solo presenta el modelo.
- Añadidas 8 pruebas unitarias directas; la suite directa más la del portal
  pasan 64/64. `pnpm ci:verify quality` pasó; `pnpm test:e2e` pasó 7/7;
  Lighthouse pasó con Rendimiento, Accesibilidad y Buenas prácticas en 100 para
  móvil y escritorio. SEO informativo: 60. Las nueve imágenes de producción se
  construyeron y LAB-04 pasó el recorrido completo con ellas.
- `pnpm test:coverage` regeneró LCOV de los cinco paquetes; Sonar local recibió
  esas coberturas y devolvió Quality Gate `PASSED`. El análisis se ejecutó en
  copia temporal porque el host no tiene Java; no se modificó configuración de
  producción ni se añadió dependencia.
- `doc/development.md` describe el límite y la forma de verificar la tarjeta.
- PR #120 pasó calidad, dependencia, PostgreSQL, navegador/Lighthouse, laboratorio
  integrado y escaneo de imágenes; se fusionó en `main` como
  `050f20138e4fc6f6ffbae7e0d008199cf8bdeb9e`. El CI de `main` #46344164444
  pasó los cinco gates; Deploy quedó omitido conforme a P4.

### Ejecución P4 · lector PostgreSQL de informes públicos · 30-11-2026

- Especificación previa: [`public-report-read-repository.md`](public-report-read-repository.md).
- `PostgresPublicScanReportReader` encapsula la lectura por ID y el historial;
  `PostgresScanStore` conserva trabajos y delega. El parser existente sigue
  transformando y validando las filas. Los fragmentos SQL compartidos siguen
  utilizándose en la lectura de la vista de dominio.
- Sin cambios de parámetros, columnas, joins, filtros, orden, límite máximo,
  mapeo, esquema, contrato o resultado.
- Pruebas directas del lector y del almacén: 78/78; typecheck y lint pasan.
  `pnpm ci:verify quality` pasó: Core 518/518, persistencia 170/170 unitarias,
  Web 155/155, API 133/133 y Worker 608/608 más 17/17 contratos; build,
  sandbox, políticas y tipos también pasan.
- PostgreSQL 19 aislado pasó: persistencia 203/203 y worker 1/1. Auditoría npm
  sin vulnerabilidades conocidas. E2E 7/7, Lighthouse móvil/escritorio con 100
  en Rendimiento, Accesibilidad y Buenas prácticas (SEO 60 informativo), y LAB-04
  completo con informe persistido y renderizado.
- Cobertura LCOV completa generada; Sonar local terminó `QUALITY GATE STATUS:
  PASSED`. El host no tiene Java, por lo que se ejecutó en el contenedor local
  Java 21. Siguen las advertencias conocidas de SCM ausente y 12 rutas LCOV
  auxiliares no resueltas; el Quality Gate pasó.
- PR #121 se fusionó en `main` como `24b1d3a3a7f05809fb83a6043078b1e3692993bb`;
  su CI de `main` #46347011495 pasó y el deploy quedó omitido durante P4.

### Ejecución P4 · almacén PostgreSQL de sellos · 30-11-2026

- Especificación previa: [`report-badge-store.md`](report-badge-store.md).
- `PostgresReportBadgeStore` encapsula emisión, resolución de alias, verificación
  y revocación. `PostgresScanStore` conserva sus firmas públicas y delega. SQL,
  parámetros, perfiles admitidos, filtros, precedencia de estados y resultados
  se mantienen sin cambios; no se tocaron certificación, tokens ni migraciones.
- Nueve pruebas unitarias directas cubren consultas y estados. Persistencia
  unitaria completa: 179/179. PostgreSQL 19 aislado, efímero y ligado a loopback:
  persistencia 203/203 y worker 1/1; el contenedor se retiró al terminar.
- `pnpm ci:verify quality` pasó con código de salida 0; auditoría: sin
  vulnerabilidades conocidas. Playwright 7/7; Lighthouse móvil y escritorio:
  Rendimiento, Accesibilidad y Buenas prácticas 100/100; SEO 60 informativo.
  El smoke de API y LAB-01 también pasaron. LAB-04 pasó con imágenes locales
  nuevas: fallo inicial esperado, retry 202, job fresco, informe persistido y
  renderizado, fases de cookies, dos perfiles de rendimiento y limpieza de
  recursos.
- Trivy 0.76.2, aplicado a las ocho imágenes y PostgreSQL 19 finales
  reconstruidos con `--pull`, no encontró vulnerabilidades altas o críticas.
  La primera pasada usó una base Nginx cacheada y detectó CVE ya corregidos en
  la nueva imagen; la repetición final con `--pull` pasó en todas las imágenes.
- Cobertura LCOV de los cinco paquetes generada. Sonar local terminó
  `QUALITY GATE STATUS: PASSED`. Se analizaron 451 ficheros indexados/358 fuentes
  TypeScript y otros lenguajes tras filtrar tests; siguen las advertencias
  conocidas de SCM ausente y 12 rutas auxiliares LCOV no resueltas.
- `doc/development.md` documenta la nueva frontera de persistencia. PR #122 se
  fusionó en `main` como `f63cd4b3079e7909ce44003c6eed2cff6883fc95`. Su CI de
  `main` #46351073830 pasó los gates; Deploy quedó omitido conforme a P4.

### Ejecución P4 · lector de certificación pública · 30-11-2026

- Especificación previa: [`public-beta-certification-reader.md`](public-beta-certification-reader.md).
- La proyección SQL de cinco campos `beta-0.1`, su tipo y su validación de fila
  pasan a `public-beta-certification-reader.ts`. Las consultas de informe por ID,
  historial y vista de dominio conservan alias, expresiones, parámetros y
  comportamiento. No se alteraron elegibilidad, ciclo de vida, SQL de escritura,
  migraciones, puntuaciones ni estados.
- Once pruebas directas del lector más las del lector de informes: 19/19.
  `pnpm ci:verify quality` pasó con loopback; suites principales: Core 518/518,
  persistencia 190 pasaron y 198 PostgreSQL se omitieron en la suite unitaria,
  Web 155/155, API 133/133 y Worker 608/608. PostgreSQL 19
  aislado: persistencia 203/203 y Worker 1/1. Playwright 7/7.
- Lighthouse móvil y escritorio: 100 en Rendimiento, Accesibilidad y Buenas
  prácticas; SEO 60 informativo. LAB-01 y LAB-04 pasaron sobre imágenes de
  producción construidas desde este árbol; LAB-04 completó retry, trabajo fresco,
  informe persistido y visible, fases de cookies, perfiles de rendimiento y
  limpieza. Trivy 0.76.2 no encontró vulnerabilidades altas o críticas según el
  gate vigente; también pasó la prueba de upgrade PostgreSQL 17 a 19. Auditoría
  de dependencias sin vulnerabilidades conocidas.
- Cobertura de los cinco paquetes y SonarQube Community local: Quality Gate
  `PASSED`, ejecutado desde el target Java 21 en la red local de SonarQube. Se
  mantiene el aviso existente de SCM no detectado en el contenedor. Deploy
  omitido durante P4. PR #123 se integró en `main` como
  `466bba68ef10d3839843b5cf298a756c55acde20`; el CI de `main` #46354725565
  pasó y Deploy quedó omitido.

### Ejecución P4 · almacén PostgreSQL de leases de trabajos · 30-11-2026

- Especificación previa: [`scan-job-lease-store.md`](scan-job-lease-store.md).
- `PostgresScanJobLeaseStore` encapsula progreso, claim, recuperación de leases,
  renovación y fallo/reintento. `scan-job-lease-contract.ts` define los tipos
  compartidos sin dependencia circular. `PostgresScanStore` conserva las firmas y delega;
  no se cambiaron SQL, parámetros, validaciones, resultados, admisión, finalización,
  esquema ni semántica de retry.
- Las pruebas directas cubren las cinco operaciones y errores. Lint y typecheck
  de persistencia pasan. Calidad integral local pasó: Core 518/518, persistencia
  206 tests aprobados y 198 omitidos por configuración, Web 155/155, API 133/133,
  Worker 608 aprobados y 1 omitido; `ci:verify quality` terminó correctamente.
- `ci:verify postgres` contra PostgreSQL 19 efímero pasó: persistencia 203/203 y
  worker 1/1. El contenedor de test se eliminó al cerrar la ejecución.
- Playwright 7/7; Lighthouse móvil y escritorio 100 en Rendimiento, Accesibilidad
  y Buenas prácticas (SEO 60 informativo); `ci:verify audit` sin vulnerabilidades.
- LAB-01 pasó. LAB-04 recorrió con artefactos productivos locales el primer fallo
  esperado, nueva admisión, job `fresh`, informe persistido y visible, fases de
  cookies y perfiles de rendimiento. Se repitió tras actualizar la imagen local
  Nginx para que Trivy y LAB-04 usaran la misma web. Trivy 0.76.2 no halló
  vulnerabilidades altas/críticas en las ocho imágenes; el ensayo PostgreSQL
  17→19 pasó sin alterar el volumen fuente.
- SonarQube Community local: Quality Gate `PASSED`. Sigue avisando de SCM no
  detectado, 12 rutas LCOV no resueltas y Node 26 no LTS; esas advertencias no se
  han suprimido ni se consideran cerradas por este corte.
- Verificación final repetida después de extraer los contratos: `ci:verify quality`,
  PostgreSQL 19, LAB-01 y LAB-04 pasaron. Trivy 0.76.2 sobre las ocho imágenes
  finales quedó limpio. E2E 7/7, Lighthouse y Sonar se ejecutaron antes de la
  extracción final de tipos; esta no modifica lógica de runtime ni cliente.
- PR #124 quedó integrado mediante squash como
  `9ead38d37f43aff1b8160d8679b1220b80c3d89d`. El workflow remoto
  `46358327319` pasó calidad, navegador, auditoría de dependencias, PostgreSQL e
  imágenes; Deploy quedó omitido. No hubo deploy durante P4.

### Siguiente corte P4 · almacén de admisión PostgreSQL · 30-11-2026

- Alcance definido antes de implementar en [`scan-admission-store.md`](scan-admission-store.md).
- Extraer `ensureDomain`, `ensureFreshScan`, `requestOnDemandScan` y
  `requestOnDemandTargetScan` de `PostgresScanStore` a un adaptador pequeño.
- Se mantienen las funciones SQL, parámetros, respuestas, validación de URL y
  políticas de admisión. No se cambian esquemas ni criterios de evaluación.
- Se requieren pruebas directas del adaptador y PostgreSQL integrado; ejecutar
  todos los gates locales antes de CI. Deploy omitido durante P4.

### Ejecución P4 · almacén de admisión PostgreSQL · 30-11-2026

- `PostgresScanAdmissionStore` encapsula alta de dominio, admisión de análisis
  vigente, solicitud bajo demanda por hostname y solicitud por URL exacta. La
  fachada conserva las firmas, SQL, parámetros, validación de ruta/query y
  respuesta pública anteriores; no se modifican funciones SQL, límites,
  políticas ni resultados del informe.
- `scan-admission-contract.ts` conserva los tipos públicos exportados desde
  `scan-store.ts`. Las pruebas directas del módulo y fachada pasan 82/82; la
  suite unitaria completa de persistencia pasa 218 y omite 198 casos sujetos a
  configuración.
- Integración PostgreSQL 19 efímera: persistencia 203/203 y Worker 1/1. `quality:check`
  pasó; Playwright 7/7; `ci:verify quality` pasó incluyendo sandbox; Lighthouse
  local móvil/escritorio 100 en Rendimiento, Accesibilidad y Buenas prácticas
  (SEO 60 informativo). LAB-01 y LAB-04 pasaron con imágenes de producción
  construidas desde este árbol; el ensayo PostgreSQL 17→19 preservó el volumen
  fuente. Trivy 0.76.2 pasó: sin vulnerabilidades altas/críticas en las ocho
  imágenes y la imagen PostgreSQL.
- SonarQube local Quality Gate `PASSED` usando el contenedor Java 21 y los cinco
  informes LCOV montados en solo lectura. La primera ejecución no encontró LCOV
  porque Docker los excluye del contexto; la repetición incluyó los informes y
  pasó. Sigue el aviso de SCM no detectado en este contenedor.
- `ci:verify audit` no pudo consultar el endpoint de npm por DNS en el host. No
  cambió `pnpm-lock.yaml` ni manifiestos; el commit inmediatamente anterior
  (`d5a52ac`, PR #124) ya tenía el gate remoto de auditoría verde. El gate remoto
  de esta PR debe volver a confirmarlo. Deploy omitido durante P4.

### Ejecución P4 · escritor PostgreSQL de informes · 30-11-2026

- `PostgresScanReportWriter` contiene la validación, saneamiento y llamada de
  finalización antes concentradas en `PostgresScanStore.completeScan`. La fachada
  conserva su firma y delega al adaptador; se mantiene la misma función SQL,
  transacción, payload, orden y serialización de parámetros, ID de salida y
  traducción de `scan_lease_lost` a `ScanLeaseLostError`.
- No cambian migraciones, políticas por hostname, admisión, evaluación jurídica,
  métricas, JSON público ni puntuaciones. El alcance está definido en
  [`scan-report-writer.md`](scan-report-writer.md).
- Pruebas directas del escritor: 4/4; suite de persistencia: 222 aprobadas y 198
  omitidas por configuración. PostgreSQL 19 efímero: persistencia 203/203 y
  Worker 1/1. `quality:check`, `ci:verify quality`, `ci:verify audit` y cobertura
  completa pasaron; Playwright 7/7; Lighthouse móvil y escritorio 100 en
  Rendimiento, Accesibilidad y Buenas prácticas (SEO 60, informativo).
- LAB-01 y LAB-04 pasaron desde imágenes construidas desde este árbol, incluido
  el reintento real y la persistencia/presentación del informe. El ensayo de
  actualización PostgreSQL 17→19 preservó el volumen fuente.
- SonarQube local Quality Gate `PASSED` con LCOV de los cinco paquetes, mediante
  la imagen Java 21 y una copia de fuentes sin metadatos Git; el SCM quedó
  desactivado para esa ejecución y se informó el aviso de versión Node 26.
- Trivy 0.76.2: las ocho imágenes de producción y la imagen PostgreSQL pasaron
  el resumen bloqueante de vulnerabilidades altas/críticas. El informe sin
  filtrar de PostgreSQL registró 72 hallazgos altos/críticos sin arreglo
  disponible; el escaneo adicional con `--ignore-unfixed`, que usa el gate,
  pasó. No se montó el socket Docker en el escáner: se analizaron archivos de
  imagen exportados en solo lectura.
- PR #125 (`refactor: isolate PostgreSQL scan admission`) pasó todos sus jobs y
  se integró en `main` como `52736ce594c4d13e77613c2adb23e12af8933c5c`. El CI de
  `main` de ese SHA también pasó; deploy omitido durante P4. Este corte del
  escritor también pasó todos los jobs de PR y se integró en `main` como
  `a07677e883d8ad942865ac2e10bca328a5e2ac3d` (PR #126). El CI postintegración
  de `main` pasó; deploy omitido durante P4.

### Ejecución P4 · parser de filas públicas PostgreSQL · 30-11-2026

- Alcance definido en [`public-scan-row-parser.md`](public-scan-row-parser.md)
  antes de editar código.
- Separar el mapeo y validación de filas públicas del SQL de lectura: informe,
  estado de dominio y estado de trabajo. Mantener los mismos tipos, errores,
  sanitización de evidencia, valores opcionales y lectura de alias.
- No cambian SQL, contratos públicos, criterios, puntuaciones ni comportamiento
  del informe. Las lecturas de informe, dominio y trabajo delegan el mapeo a este
  módulo puro; el SQL y la resolución de alias siguen en la fachada.
- Pruebas directas y fachada: 82/82. Suite de persistencia: 234 pasaron y 198
  PostgreSQL se omitieron en esa ejecución sin base de datos; suite integrada con
  PostgreSQL 19: 203/203. Se probaron saneamiento de evidencia, equivalencia de
  errores y acceso restringido al resumen interno de Grumphya.
- `pnpm quality:check` pasó lint, tipos, 1.648 pruebas, compilaciones y laboratorio
  Docker. `pnpm test:e2e` pasó 7/7. Lighthouse en laboratorio dio 100 en
  Rendimiento, Accesibilidad y Buenas prácticas en escritorio y móvil; SEO 60
  informativo. `pnpm ci:verify audit` no detectó vulnerabilidades conocidas.
- SonarQube Community local pasó el Quality Gate (463 ficheros indexados). Quedan
  sus avisos conocidos de 12 rutas LCOV sin resolver, SCM no detectado en la copia
  temporal y Node 26 no LTS. Trivy 0.76.2 pasó las imágenes locales de los ocho
  componentes y PostgreSQL 19 sin hallazgos HIGH/CRITICAL según el gate.
- LAB-01 y LAB-04 pasaron con imágenes reconstruidas desde este árbol: migraciones,
  salud de API y flujo UI/API/worker/runtime/Chromium hasta persistir y presentar
  el informe. Los recursos efímeros propios se limpiaron; no se tocaron otros
  stacks. PR #127 se integró en `main` como `be9375e957d6dc215486687e96f220471f4271a9`;
  CI del PR #46378177611 y CI posterior de `main` #46378828709 pasaron. Deploy
  omitido durante P4.

### Ejecución P4 · lector público de estado de trabajo · 30-11-2026

- Contrato definido antes del cambio en [`public-scan-job-reader.md`](public-scan-job-reader.md).
- `PostgresPublicScanJobReader` encapsula consulta y mapeo del estado del trabajo; `PostgresScanStore` conserva su API y delega. Se mantienen SQL, parámetros, filtro `domain-v5/requested`, exclusión de dominios dados de baja, asociación del informe, diagnósticos y respuesta.
- Pruebas del módulo y fachada, suite de persistencia, PostgreSQL 19, `quality:check`, `sandbox:check`, E2E, Lighthouse, LAB-01 y LAB-04 pasaron según la ejecución local de este corte. SonarQube Community Quality Gate pasó con 372 fuentes analizadas.
- Trivy 0.76.2 pasó el resumen del gate en las ocho imágenes de aplicación y PostgreSQL 19, exportadas como archivos temporales y analizadas sin montar el socket Docker. El informe diagnóstico sin `--ignore-unfixed` de PostgreSQL encontró 72 vulnerabilidades altas/críticas sin arreglo disponible; el informe usado por el gate no tiene hallazgos bloqueantes.
- `pnpm ci:verify audit` pasó tras contar con autorización para enviar los metadatos de dependencias a npm: ambas auditorías informaron «No known vulnerabilities found».
- PR #128 se integró en `main` como `bca801754bd35cbff8b0c54a6380b8e6380d6f27`; el CI posterior #777 pasó en los seis jobs. El deploy quedó omitido durante P4.
- No se modifican reglas de informe, criterios, puntuaciones ni despliegue.

### Ejecución P4 · lector público de estado de dominio · 30-11-2026

- Contrato definido antes del cambio en [`public-scan-domain-reader.md`](public-scan-domain-reader.md).
- `PostgresPublicScanDomainReader` encapsula la consulta y el mapeo del estado base; `PostgresScanStore` conserva la validación de URL, la API pública y la resolución de alias. Reutiliza las columnas y joins laterales públicos existentes, incluido el resumen de auditoría interna. No altera SQL semántico, respuestas, contratos ni reglas de informe.
- `pnpm ci:verify quality`, `pnpm quality:check`, `pnpm sandbox:check` y `pnpm test:coverage` pasaron. La cobertura recorrió los cinco paquetes: 1.663 pruebas aprobadas y una prueba de Worker omitida. `pnpm test:e2e` pasó 7/7; Lighthouse local puntuó 100 en Rendimiento, Accesibilidad y Buenas prácticas en escritorio y móvil (SEO 60 informativo).
- `pnpm ci:verify postgres` pasó en PostgreSQL 19 efímero y limpio: persistencia 204/204 y Worker 1/1, incluida la prueba de aprovisionamiento que crea y elimina su base y roles de prueba. `scan-store.postgres.spec.ts` aporta 172/172 casos específicos. El ensayo de actualización PostgreSQL 17→19 pasó con `pgvector` 0.8.7 y conservó el volumen fuente.
- El smoke de API, LAB-01 y LAB-04 pasaron con imágenes únicas construidas desde este árbol. LAB-04 completó reintento, solicitud, navegación real, auditoría de cookies por fases, ambos perfiles de rendimiento, persistencia y presentación del informe; limpió los recursos etiquetados propios.
- `pnpm ci:verify audit` pasó. Trivy 0.76.2 analizó las ocho imágenes de aplicación y PostgreSQL 19; el resumen del gate no detectó hallazgos HIGH/CRITICAL bloqueantes. El informe diagnóstico PostgreSQL sin `--ignore-unfixed` encontró 72 vulnerabilidades HIGH/CRITICAL, todas sin arreglo disponible (71 HIGH y 1 CRITICAL); el informe de gate con la política CI pasó.
- SonarQube Community local pasó Quality Gate con 467 archivos indexados (374 fuentes TypeScript), LCOV de los cinco paquetes y el contenedor Java 21. Se desactivó la lectura SCM porque el escáner no podía resolver la ruta `.git` del worktree macOS; Sonar informó además 12 rutas LCOV no resueltas bajo artefactos de Lighthouse.
- Las verificaciones locales están completas. Aún no se ha hecho push, no se han ejecutado CI de rama ni de `main`, y no se hará deploy durante P4.

### Ejecución P4 · resolución pública de dominios y alias · 30-11-2026

- Contrato fijado antes del código en [`public-scan-domain-resolution.md`](public-scan-domain-resolution.md). El corte separa de `PostgresScanStore` la validación de URL y la composición de las lecturas base con la resolución recursiva de alias.
- `PublicScanDomainResolver` recibe un lector base inyectado; no conoce PostgreSQL, sellos ni una lista de clientes. Se conserva el comportamiento vigente: URL exacta y `resolveAlias=false` omiten alias; solo evidencia vigente 301/308 de `DS-HTTP-01` GET resuelve; se preservan cadenas, hostname consultado, errores y respuesta cuando falta el destino. No se añadió una política de alias por cliente ni detección de ciclos; eso queda para P5.
- Revisión independiente de tres subagentes coincidió en el alcance P4 si era una extracción literal. Una revisión detectó que el primer borrador omitía la recursión histórica; se corrigió antes de cerrar y la prueba de cadena verifica los tres accesos esperados.
- `pnpm ci:verify quality` y `pnpm ci:verify audit` pasaron localmente. La suite estándar de cinco paquetes pasó 1.674 tests; `pnpm ci:verify postgres` pasó con persistencia 204/204 y Worker 1/1 sobre PostgreSQL 19 efímero. `pnpm test:e2e` pasó 7/7 y `pnpm test:lighthouse` obtuvo Rendimiento, Accesibilidad y Buenas prácticas 100 en escritorio y móvil (SEO 60 informativo).
- LAB-04 pasó el recorrido de reintento, solicitud, navegador, cookies por fases, ambos perfiles de rendimiento, persistencia y presentación terminal usando imágenes de este árbol. Los recursos efímeros de LAB-04 y PostgreSQL se retiraron; los contenedores existentes de otros stacks no se modificaron.
- SonarQube Community Quality Gate pasó con 468 archivos indexados y 374 fuentes TypeScript. Se desactivó la lectura SCM por la ruta del worktree. Sonar avisó de 67 rutas LCOV no resueltas —la primera `dist/catalog-aware-scan-executor.js`— y de `node_modules` simbólicos fuera del montaje; ambos avisos se conservarán para una limpieza de cobertura separada, aunque el gate pasó.
- El inventario delegado no justificó eliminar tests. Señaló
  `worker/src/data/public-policy-language-catalog.ts` sin consumidores; el usuario
  autorizó eliminarlo y retirar la instrucción antigua que lo exigía. La detección
  vigente continúa junto al crawler.
- El cambio está listo localmente. Falta push, CI de rama e integración de `main`; deploy omitido durante P4.

### Ejecución P4 · presentador del resumen de auditoría interna · 30-11-2026

- El contrato del módulo y su alcance constan en
  [`internal-audit-summary-presenter.md`](internal-audit-summary-presenter.md)
  antes de la extracción. `InternalAuditSummary` y sus textos/grupos salen de
  `public-scan-portal.tsx` a un componente aislado. Se conservan estados,
  contenido, fecha, accesibilidad, clases, integración y límite a Grumphya; no
  se cambia la evaluación ni el comportamiento de auditoría.
- Revisión independiente confirmó equivalencia literal. Una observación llevó
  a precisar en la especificación que durante `running` se conservan los estados
  del resumen recibido, como hacía el componente original; los estados
  desconocidos se presentan como pendientes. Se añadió prueba para ambos casos.
- Pruebas directas del presentador y portal: 59/59. Cobertura completa: Core
  518/518; Persistencia 260 aprobadas y 199 omitidas por requerir PostgreSQL;
  Web 160/160; API 133/133; Worker 608 aprobadas y 1 omitida. PostgreSQL 19
  efímero: Persistencia 204/204 y Worker 1/1. `ci:verify quality`, auditoría de
  dependencias y sandbox pasaron localmente; Playwright 7/7 y Lighthouse 100 en
  Rendimiento, Accesibilidad y Buenas prácticas en escritorio y móvil (SEO 60
  informativo).
- LAB-01 y LAB-04 pasaron con imágenes construidas desde este árbol. LAB-04
  completó reintento, UI, API, worker, runtime, Chromium, fases de cookies,
  perfiles móvil/escritorio, persistencia y presentación. SonarQube Community
  local pasó Quality Gate con 462 archivos indexados y cobertura LCOV; avisó de
  12 rutas no resueltas de artefactos Lighthouse y de Node 26 no LTS. La
  auditoría Trivy 0.76.2 pasó en las ocho imágenes y PostgreSQL 19; el resumen
  del gate no halló vulnerabilidades altas/críticas. La prueba de actualización
  PostgreSQL 17→19 pasó y conservó el volumen fuente. La
  auditoría interna de producción de Grumphya se consultó en modo solo lectura:
  informe vigente `1904f09d-1778-481e-901b-a05f9cc36306`, estado `complete`,
  14/14 criterios `pass`. No hubo cambios en producción.
- PR #131 se integró en `main` como
  `0bf55beb8fa9c2a7af7075dc2bf7b5bece83f185`. El CI posterior #783 pasó los
  cinco gates y omitió Deploy conforme a P4.
- No hubo cambios en producción ni en criterios o reglas del informe.

### Ejecución P4 · transporte Unix del auditor de processor · 30-11-2026

- Contrato previo: [`processor-auditor-transport.md`](processor-auditor-transport.md).
- `ProcessorAuditorTransport` separa la validación y uso del socket Unix, framing,
  límites, UUID, timeout y cancelación. `ProcessorAuditorClient` conserva las dos
  operaciones, validadores de envelope/esquema y fallbacks. No cambian protocolo,
  auditorías, estados, criterios, logs, configuración ni presentación.
- Revisiones independientes no encontraron regresiones. Ajustaron el contrato
  para fijar quién establece los timeouts y separar explícitamente la evidencia
  del socket real de LAB-04. Los diagnósticos técnicos colapsados a `null` siguen
  intactos y no se convierten en conclusiones del dominio.
- Pruebas directas finales de transporte, cliente y socket: 15/15; lint y
  typecheck de Worker pasaron. En el SHA final pasaron `ci:verify quality` y
  cobertura completa de los cinco paquetes. PostgreSQL 19
  limpio: Persistencia 204/204 y Worker 1/1. E2E 7/7, Lighthouse local 100 en
  Rendimiento, Accesibilidad y Buenas prácticas en ambos perfiles (SEO 60
  informativo), Chromium aislado, LAB-01 y LAB-04 completo.
- SonarQube Community local pasó Quality Gate con 374 fuentes TypeScript
  analizadas; se escaneó una copia temporal con repositorio Git autónomo para
  evitar el puntero externo del worktree. Trivy 0.76.2 pasó en ocho imágenes de
  aplicación y PostgreSQL con cero hallazgos bloqueantes HIGH/CRITICAL. El
  informe diagnóstico de PostgreSQL registró 71 HIGH y 1 CRITICAL, todos sin
  arreglo publicado. `ci:verify audit` pasó sin vulnerabilidades conocidas.
- Playwright se ejecutó en un puerto temporal porque el 4173 está ocupado por la
  vista previa activa de `feat/uxui`; no se detuvo. LAB-04 y PostgreSQL retiraron
  solo recursos efímeros propios. No se modificaron datos ni servicios de
  producción.
- PR #132 se abrió contra `main`; CI #784 y la repetición #785 pasaron los cinco
  gates y omitieron Deploy. Se integró por squash como
  `90ce1e477f4195a358001615f98503cf7bedd0b0`; el CI posterior de `main` #786
  también pasó los cinco gates y omitió Deploy. Sin cambios en producción.

### Ejecución P4 · diagnóstico del auditor interno en `/app` · 30-11-2026

- El runner ya produce `completedOperations` y `reasonCode`, pero el servidor
  convierte un resultado fallido en un resumen `review`; el cliente también
  reduce socket, timeout, cancelación y protocolo inválido a `null`. El worker no
  puede distinguir estas causas porque recibe solo `InternalAuditPublicSummary`.
- El contrato previo está en
  [`processor-auditor-diagnostics.md`](processor-auditor-diagnostics.md). Por
  decisión del desarrollador, los códigos y contadores allowlistados aparecerán
  en el resumen existente de `/app` del informe de Grumphya, cuya consulta es
  pública. Se separan del resumen de criterios y no modifican sus estados ni
  reglas.
- La feature quedó especificada en
  [`processor-auditor-diagnostics.md`](processor-auditor-diagnostics.md).
  Runner, protocolo v2, transporte, worker, persistencia inmutable y lector
  público conservan un diagnóstico acotado y separado de los 14 criterios.
  `ds_read` consulta el campo y `ds_worker` solo lo persiste mediante la función
  de completion; el test de privilegios acredita ambas barreras.
- El servicio API solo lo proyecta para Grumphya, incluso cuando el resumen
  queda en `review`. `/app` traduce códigos cerrados a texto público, no muestra
  códigos crudos ni detalles privados y no modifica las evaluaciones legales,
  sus notas ni la certificación.
- Se añadió una prueba integrada con respuestas firmadas que recorre runner,
  socket Unix real, cliente, executor, processor, PostgreSQL y lectura pública;
  compara sin cambios los 14 criterios persistidos y servidos. LAB-04 sigue
  siendo una regresión distinta porque desactiva el auditor interno.
- Lectura de producción del 30-11-2026, sin solicitar análisis: el scope general
  está `fresh` con informe de las 14:45 y 14/14 `pass`; la URL exacta
  `https://grumphya.com/` tiene un informe anterior vencido (08:24) con estado
  `review` y 14/14 `unknown`. En 12 horas no aparecen eventos de diagnóstico del
  auditor en logs de Worker ni del subauditor; ambos contenedores están activos y
  no registran reinicios. Esto confirma diferencia por scope y falta de causa
  diagnóstica para el informe anterior, no explica por sí solo aquella ejecución.
- Validación local final: Core 549/549; Persistencia 265/265 unitarios y
  209/209 PostgreSQL; Worker 632/632 (2 omitidos) y 2/2 PostgreSQL integrados;
  API 137/137; Web 165/165. `pnpm quality:check` pasó dentro del contenedor Linux
  de desarrollo: lint, typecheck, todas las suites unitarias y builds. Pasaron
  Playwright 7/7, contratos LAB 17/17, registro de migraciones (78), preflight
  y `sandbox:check`. Lighthouse obtuvo 100 en Rendimiento, Accesibilidad y
  Buenas prácticas en móvil y escritorio; SEO 60 informativo. Playwright usó
  un puerto alternativo porque 4173 pertenece a un preview activo; no se tocó.
- El build Web descubrió y resolvió una importación del parser desde el barrel
  de Core que incorporaba módulos de Node al bundle del navegador. El parser
  ahora tiene una exportación dedicada y no arrastra runtime de servidor.
- SonarQube Community local pasó el Quality Gate con cobertura LCOV; detectó dos
  reglas de ordenación sin comparador locale explícito, corregidas antes de la
  pasada final. Trivy 0.76.2 pasó las ocho imágenes de aplicación y la imagen
  PostgreSQL en el gate de vulnerabilidades con arreglo disponible. El informe
  bruto de PostgreSQL conserva 71 HIGH y 1 CRITICAL, los 72 sin arreglo
  publicado.
- LAB-01 y LAB-04 pasaron de nuevo con las imágenes finales. LAB-04 recorrió el
  primer fallo sintético, reintento, informe persistido y presentación web. El
  laboratorio y `sandbox:check` retiraron únicamente sus recursos efímeros
  etiquetados; los contenedores activos previos quedaron intactos.
- El commit `faadd674d013597c1417ac66ffd7161de21b957f` está en el PR #133. El CI
  #787 pasó todos sus jobs (calidad, PostgreSQL, auditoría, Playwright/Lighthouse y
  build/smokes/LAB/Trivy); el deploy quedó omitido. El PR sigue abierto y no se ha
  integrado ni desplegado. P4 no autoriza cambios en producción.

### Ejecución P4 · tres presentadores del resumen público · 30-11-2026

- Contrato previo: [`report-summary-presenter-batch.md`](report-summary-presenter-batch.md).
  Se extrajeron la presentación de certificación, el resumen de privacidad y las
  notas de lectura del informe en tres componentes con pruebas independientes.
  El portal conserva las reglas de elegibilidad, evaluación, puntuación y
  composición; no cambian datos, estados, textos, contratos ni estilos.
- La revisión independiente no encontró regresiones de comportamiento. `ci:verify
  quality` pasó desde el árbol final: Core 549/549, Persistencia 265 aprobadas y
  204 omitidas por requerir PostgreSQL, Web 177/177, API 137/137, Worker 632
  aprobadas y 2 omitidas; lint, typecheck, builds, preflight y sandbox también
  pasaron. PostgreSQL 19 aislado: Persistencia 209/209 y Worker 2/2.
- Playwright 7/7; LAB-01 y LAB-04 completos con imágenes nuevas, incluyendo
  reintento, evidencia por fase, métricas de ambos perfiles, persistencia y
  presentación del informe. Smoke API, Chromium sin red y runtime Docker pasaron.
  Lighthouse móvil y escritorio: 100 en Rendimiento, Accesibilidad y Buenas
  prácticas; SEO 60 informativo por `noindex`.
- SonarQube Community pasó Quality Gate. Registró 12 rutas LCOV no resueltas,
  ausencia de metadatos SCM en la imagen de análisis y aviso por ejecutar Node 26
  fuera de sus versiones recomendadas; se mantienen como deuda diagnóstica, no
  como hallazgos del cambio. Trivy 0.76.2 y `ci:verify audit` pasaron: ninguna
  vulnerabilidad HIGH/CRITICAL con arreglo disponible. El informe bruto de
  PostgreSQL conserva 72 HIGH/CRITICAL sin arreglo; el gate correspondiente a
  arreglos disponibles quedó limpio. La actualización sintética PostgreSQL
  17→19 pasó y preservó su volumen fuente.
- Las pruebas y laboratorios usaron recursos efímeros aislados y fueron retirados;
  la vista activa de otros proyectos no se detuvo. El cambio está listo para
  push y CI en el PR #133; después se actualizará este registro con el resultado
  remoto. No se hará deploy durante P4.

### Ejecución P4 · etiquetas TLS, timeout y URL de entrada · 30-11-2026

- Contrato previo: [`p4-diagnostics-and-url-input-batch.md`](p4-diagnostics-and-url-input-batch.md).
  Core extrae el mapeo cerrado de errores TLS; Worker extrae la política de timeout
  del comando executor; Web extrae la adición literal del esquema HTTPS por defecto.
  Se mantienen etiquetas, fallback, 158000/38000 ms, regex, cadena y URL final.
- Las pruebas directas de Core (15 etiquetas y fallback), Worker (perfiles y
  fallback) y Web (input vacío, whitespace, esquemas, host/ruta/query; incluido
  `HTTPS://` en mayúsculas) pasaron. Suites: Core 605/605, Web 238/238 y Worker
  729 aprobadas con 2 omitidas; lint y typecheck por paquete pasaron.
- `ci:verify quality`, PostgreSQL (Persistencia 209/209, Worker 2/2),
  `ci:verify audit`, Playwright 7/7, LAB-01 y LAB-04 serial pasaron localmente.
  Lighthouse móvil 100/100/100 y escritorio 99/100/100; SEO 60 informativo y sin
  solicitudes externas detectadas. Sonar Community Quality Gate pasó con 444
  fuentes TypeScript.
- Las nueve imágenes finales `linux/amd64` pasaron smoke de API, runtime y
  Chromium sin red. Trivy 0.76.2 no encontró H/C bloqueantes en las nueve tags.
  El ensayo PostgreSQL 17→19 preservó 2/2 filas, 5/5 roles y el volumen fuente.
  Se retiraron las diez tags temporales y recursos del ensayo; los contenedores de
  laboratorio preexistentes quedaron intactos.
- Gates locales cerrados. Commit `da70ba1` en PR #133; CI #800 pasó los cinco
  gates obligatorios y omitió Deploy conforme a P4.

### Ejecución P4 · límites de adquisición y diagnóstico runtime · 01-12-2026

- Contrato previo: [`p4-acquisition-boundaries-batch.md`](p4-acquisition-boundaries-batch.md).
  Se extrajeron tres fronteras compatibles: política pura de snapshots por fase,
  ensamblador puro de evidencia documental y política segura de recuperación/readiness
  del socket del coordinador. Las fachadas conservan navegación, evaluación,
  persistencia y contrato del informe.
- Las trazas del coordinador registran fases correlacionadas por UUID y códigos
  allowlisted, sin URL, hostname, payload ni errores crudos. La revisión paralela
  encontró dos errores de diagnóstico; se corrigieron y se añadieron regresiones
  para el callback de progreso al EOF y la respuesta demasiado grande.
- `ci:verify quality` pasó: Core 605/605, Persistencia 293 aprobadas y 204
  omitidas por requerir PostgreSQL, Web 239/239, API 199/199 y Worker 761
  aprobadas y 2 omitidas; lint, tipos, build y sandbox pasaron. PostgreSQL 19
  aislado pasó con Persistencia 209/209 y Worker 2/2; `ci:verify audit` no halló
  vulnerabilidades conocidas.
- Playwright 7/7 y LAB-04 completo pasaron con ocho imágenes reconstruidas: el
  navegador repitió el análisis tras recrear el coordinador, el trabajo llegó a
  `fresh`, y el informe persistió y se presentó. Lighthouse móvil y escritorio:
  Rendimiento, Accesibilidad y Buenas prácticas 100/100/100; SEO 60 informativo.
  Trivy 0.76.2 no halló HIGH/CRITICAL bloqueantes en las ocho imágenes de app ni
  en el gate PostgreSQL.
- SonarQube Community pasó el Quality Gate sobre el snapshot Git convencional;
  analizó 446 archivos fuente. El reporte LCOV dejó 14 rutas de artefactos `dist`
  sin resolver. El análisis se envió solo a la instancia local.
- Commit local `63c1daa`; listo para push al PR #133 y CI de rama. CI remoto
  todavía pendiente; deploy omitido durante P4.

### Ejecución P4 · proyecciones de observación de privacidad · 01-12-2026

- Contrato previo: [`p4-privacy-observation-projections-batch.md`](p4-privacy-observation-projections-batch.md).
  Se extrajeron tres responsabilidades puras: coincidencia/normalización de
  observaciones, proyección pública de evidencia y cookies por fase, y proyección
  de servicios observados. `privacy-assessment-builder.ts` conserva la evaluación
  de criterios y la orquestación.
- Las pruebas verifican los límites de ocho dominios y veinte cookies, así como
  referencias omitidas, snapshots por fase y serialización segura. Las salidas
  mantienen exactamente los estados, reglas, puntuaciones y payloads previos.
- Verificación local: seis suites focalizadas, 99 pruebas; `ci:verify quality`,
  PostgreSQL aislado (Persistencia 209/209, Worker 2/2), auditoría de dependencias,
  Playwright 7/7, LAB-04 completo, Lighthouse móvil/escritorio (100 en
  Rendimiento, Accesibilidad y Buenas prácticas) y SonarQube Community Quality
  Gate `PASSED`. Trivy y el ensayo de actualización PostgreSQL 17→19 también
  pasaron localmente. `git diff --check` pasó.
- Commit `362ec9d` subido al PR #133. CI #802 terminó verde en los cinco gates:
  calidad, Playwright/Lighthouse, PostgreSQL, auditoría de dependencias y
  construcción/escaneo de imágenes con LAB-04. Deploy omitido durante P4.

### Ejecución P4 · políticas del crawler de documentos públicos · 01-12-2026

- Contrato previo: [`p4-public-policy-crawler-policies-batch.md`](p4-public-policy-crawler-policies-batch.md).
  Se extrajeron políticas independientes para validación/clasificación de
  respuestas, presupuestos de recorrido y precedencia del resultado. El crawler
  conserva la navegación, acumulación de evidencias y orquestación; permanecen
  distintas las rutas de política del sitio y recibos explícitos de proveedores.
- La revisión independiente comparó el comportamiento previo y no encontró
  cambios semánticos: límites inclusivos/exclusivos, abortos, contadores y
  precedencia global se conservan. Las diez suites focalizadas pasaron (120
  pruebas); ESLint, typecheck y `git diff --check` pasaron.
- En el árbol final también pasaron `ci:verify quality` (Core 605/605,
  Persistencia 293 aprobadas y 204 omitidas por requerir PostgreSQL, Web 239/239,
  API 199/199 y Worker 792 aprobadas y 2 omitidas), PostgreSQL aislado
  (Persistencia 209/209, Worker 2/2), `ci:verify audit`, Playwright 7/7, LAB-04
  integrado, Lighthouse móvil/escritorio (Rendimiento, Accesibilidad y Buenas
  prácticas 100/100) y SonarQube Community Quality Gate. Trivy no encontró
  HIGH/CRITICAL bloqueantes. Sonar mantiene 14 rutas LCOV de artefactos `dist`
  sin resolver y los avisos ya documentados de SCM/Node.
- Commit `9a3dbd5` subido al PR #133. CI #804 pasó los cinco gates obligatorios:
  calidad, Playwright/Lighthouse, PostgreSQL, auditoría de dependencias y
  construcción/escaneo de imágenes con LAB-04. Deploy omitido durante P4.

### Ejecución P4 · proyección de resultados de privacidad · 01-12-2026

- Contrato previo: [`p4-privacy-result-projection-batch.md`](p4-privacy-result-projection-batch.md).
  Se extrajeron tres decisiones puras: resultado y cobertura de observación de
  privacidad, proyección de controles DS-PRIV-05/06, y proyección de métricas
  DS-QUAL-02. El observer mantiene navegación y captura; la fachada de evidencia
  compone los proyectores.
- Las ocho suites focalizadas pasaron (119 pruebas); `ci:verify quality` pasó
  (Core 605/605, Persistencia 293 aprobadas y 204 omitidas por requerir PostgreSQL,
  Web 239/239, API 199/199 y Worker 817 aprobadas y 2 omitidas). PostgreSQL
  aislado pasó con Persistencia 209/209 y Worker 2/2; Playwright pasó 7/7; LAB-04
  recorrió retry, fases de cookies, perfiles de rendimiento y persistencia hasta
  presentar el informe; Lighthouse móvil y escritorio dio 100 en Rendimiento,
  Accesibilidad y Buenas prácticas, con SEO 60 informativo.
- SonarQube Community Quality Gate pasó analizando 555 archivos en el SHA
  `7cb44fd`. Quedó un aviso por 15 rutas LCOV de artefactos `dist` sin resolver.
  Trivy 0.76.2 y el resumidor de CI no encontraron
  HIGH/CRITICAL bloqueantes en las ocho imágenes de aplicación y PostgreSQL;
  el ensayo PostgreSQL 17→19 pasó y preservó el volumen fuente. El análisis
- local de dependencias fue bloqueado por auto-review al solicitar red a npmjs
  con el árbol de dependencias; el gate de dependencias remoto pasó en CI.
- `git diff --check` pasó. El commit `7cb44fd` está en el PR #133. CI #805 pasó
  los cinco gates obligatorios: calidad, Playwright/Lighthouse, PostgreSQL,
  auditoría de dependencias y construcción/escaneo de imágenes con LAB-04; el
  deploy quedó omitido durante P4. No se cambió puntuación, estado legal,
  navegación ni payloads.

### Ejecución P4 · adaptador de respuestas runtime y política de ingesta de rendimiento · 01-12-2026

- Contrato previo: [`p4-runtime-performance-ingestion-batch.md`](p4-runtime-performance-ingestion-batch.md).
  Se extrajeron el adaptador de respuestas y errores del ejecutor Docker y la
  política de allowlist/sanitización de métricas DS-QUAL-02. El coordinador
  conserva la ejecución y las decisiones de ingestión mantienen la precedencia,
  estados y validaciones existentes.
- Las suites del adaptador y runner pasaron (65 pruebas), junto con suites
  focalizadas de Core. `ci:verify quality` pasó localmente: Core 625/625, Web
  239/239, API 199/199, Worker 833/833; Persistencia 293 pasaron y 204 se
  omitieron por necesitar PostgreSQL. PostgreSQL aislado pasó con Persistencia
  209/209 y Worker 2/2. Playwright 7/7, LAB-04 integrado, Lighthouse móvil y
  escritorio (Rendimiento, Accesibilidad y Buenas prácticas 100) y ensayo de
  actualización/restauración PostgreSQL 17→19 pasaron.
- SonarQube Community aprobó el Quality Gate sobre 474 archivos; por una
  limitación de montaje de Docker Desktop, el escaneo local se ejecutó con SCM
  desactivado. Trivy 0.76.2 y el resumidor pasaron: ocho imágenes de aplicación
  y PostgreSQL 19 no tienen HIGH/CRITICAL bloqueantes según el filtro de CI. El
  informe bruto PostgreSQL conserva 72 hallazgos sin arreglo disponible.
- Commit `cc3bf6b` subido al PR #133. CI #46562090685 pasó los cinco gates:
  calidad, Playwright/Lighthouse, PostgreSQL, auditoría de dependencias y
  construcción/escaneo de imágenes con LAB-04. Deploy omitido durante P4. No se
  cambiaron puntuación, resultado legal, perfil de medición ni payloads públicos.

### Lote P4 · proyección del inventario de navegador y adaptador de proceso Docker · 01-12-2026

- Contrato previo: [`p4-worker-boundaries-batch.md`](p4-worker-boundaries-batch.md).
  `privacy-browser-observer.ts` conserva navegación y llamadas Playwright; la
  normalización, filtrado, límites y completitud de snapshots pasan a un módulo
  puro. `docker-runtime-coordinator-runner.ts` conserva selección y orquestación;
  `docker-process-adapter.ts` concentra spawn, stdin, señales, timeout, límites,
  eventos JSONL y diagnósticos seguros.
- Las pruebas directas y las suites de fachada pasaron: 81/81 pruebas; lint y
  typecheck del Worker pasaron. `ci:verify quality` recorrió todas las suites,
  lint, tipos, build y sandbox; la primera ejecución sin elevación encontró el
  bloqueo del sandbox al escuchar en 127.0.0.1, y la repetición autorizada pasó.
  PostgreSQL 19 aislado pasó Persistencia 210/210 y Worker 2/2; auditoría local
  de dependencias pasó.
- Playwright 7/7 y LAB-04 integrado pasaron. LAB-01 confirmó migraciones y
  arranque de API. Lighthouse móvil y escritorio obtuvo 100 en Rendimiento,
  Accesibilidad y Buenas prácticas; SEO 60 informativo. SonarQube Community
  pasó Quality Gate sobre 587 archivos con LCOV; mantiene 16 rutas de artefactos
  `dist` sin resolver y la advertencia ya conocida de Node 26.
- CI #808 pasó los cinco gates en el cambio base. El commit `b24a4fa` pasó CI #809
  en los cinco gates obligatorios, incluida construcción/escaneo y LAB-04; Deploy
  quedó omitido. No se desplegó.

### Lote P4 · presentador de Privacidad y controles de proveedores · 01-12-2026

- Contrato: [`p4-privacy-presenter-and-vendor-controls-batch.md`](p4-privacy-presenter-and-vendor-controls-batch.md).
- `privacy-criterion-presenter.ts` extrae del portal las etiquetas, los estados
  visuales y los resúmenes de evidencia de Privacidad. Conserva textos,
  precedencias y `assessment.score`; no recalcula resultados ni puntuaciones.
  `privacy-vendor-controls-observer.ts` contiene la interacción Chromium con los
  controles por proveedor; `privacy-browser-observer.ts` mantiene la secuencia,
  los límites y la composición de observaciones.
- Pruebas modulares: Web presentador y portal 59/59; controles de proveedor 8/8,
  incluidos persistencia fallida e inventario incompleto posterior a recarga.
  La revisión independiente no detectó regresiones semánticas. `git diff --check`
  y las comprobaciones Web/Worker de lint y tipos pasaron.
- Validación local integral: `ci:verify quality` pasó (incluido sandbox); la
  cobertura completa pasó; PostgreSQL 19 aislado pasó Persistencia 210/210 y
  Worker 2/2; auditoría de dependencias, Playwright 7/7, LAB-01, LAB-04 y
  Lighthouse móvil/escritorio pasaron. Rendimiento, Accesibilidad y Buenas
  prácticas obtuvieron 100; SEO 60 es informativo. SonarQube Community pasó el
  Quality Gate; mantiene 17 rutas LCOV `dist` sin resolver y la advertencia
  conocida de Node 26.
- Commit `a285d28` subido al PR #133. CI #810 pasó los cinco gates obligatorios,
  incluida construcción/escaneo y LAB-04; Deploy quedó omitido. No se desplegó.

### Lote P4 en ejecución · argumentos Docker y ciclos de egress del coordinador

- Contrato previo: [`p4-runtime-coordinator-boundaries-batch.md`](p4-runtime-coordinator-boundaries-batch.md).
- `runtime-container-arguments.ts` fija los argumentos completos de executor,
  broker, navegador y CLI Docker. `runtime-egress-lifecycle.ts` separa la
  preparación del socket, arranque/readiness del broker y readiness/parada del
  proxy. `docker-runtime-coordinator-runner.ts` mantiene la orquestación de
  sesión y limpieza; no cambian aislamiento, timeouts, errores ni resultados.
- Pruebas modulares y de fachada: 74/74 en cuatro suites (argv 7/7, ciclo de
  egress 9/9 y coordinador/adaptador Docker 58/58); lint y typecheck de Worker
  pasan.
  `ci:verify quality`, cobertura completa, PostgreSQL 19, auditoría de
  dependencias, Playwright 7/7, Lighthouse móvil/escritorio (100 en Rendimiento,
  Accesibilidad y Buenas prácticas), SonarQube Quality Gate, LAB-01 y LAB-04
  pasaron localmente sobre el árbol final. SonarQube Community analizó 501
  fuentes y aprobó el Quality Gate con SCM desactivado porque el worktree usa
  un puntero Git externo al contenedor. LAB-04 recorrió UI, reintento,
  persistencia, fases de cookies, perfiles de rendimiento e informe terminal.
- Commit `b6322a6` integrado en `main` como `7ae3fa22f19080de70ffe63724efb20d8266125b`.
  CI de PR #811 y CI posterior de `main` #812 pasaron los gates obligatorios;
  Deploy quedó omitido. No hubo deploy durante P4.

### Lote P4 en curso · política de fallos y limpieza de recursos runtime

- Contrato previo: [`p4-runtime-failure-and-cleanup-batch.md`](p4-runtime-failure-and-cleanup-batch.md).
  La política de mapeo y diagnóstico se separa en `runtime-failure-policy.ts`;
  las primitivas Docker de limpieza y espera de proceso pasan a
  `runtime-resource-cleanup.ts`. El coordinador conserva banderas, lifecycle y
  secuencia. Se añadió una regresión para un fallo encontrado en la revisión: el
  borrado fallido de la red privada se registraba pero su resultado `false` no
  hacía fallar el cierre.
- Suites del cambio y fachada: 81/81; Worker completo, 904 pasaron y 2 se
  omitieron. Se cubren también los dos resultados terminales del broker: el
  proceso cierra pese al fallo al borrar el contenedor, y el proceso ignora
  SIGTERM, recibe SIGKILL y deja el cierre marcado como fallido. Lint y typecheck
  del Worker pasaron; `git diff --check` pasó. La suite completa necesitó permiso
  de sockets locales porque el sandbox devolvía `EPERM`.
- Falta el gate integrado de LAB-01/LAB-04 y los gates completos del repositorio.
  El daemon de Docker no está disponible en este equipo (`docker.sock` ausente)
  y la instalación offline no tiene un tarball requerido por el lockfile. No se
  ha hecho push ni deploy. Reanudar validación integrada cuando vuelva el
  entorno local; P4 no permite deploy.

### Estado de avance P4 revisado · 01-12-2026

- No se publica un porcentaje de avance ni de esfuerzo restante: el plan no
  pondera las tareas. La lista de cortes completos y pendientes es la referencia.
- El portal y los presentadores, la mayor parte de persistencia, y varias
  fronteras de adquisición, privacidad, crawler, rendimiento y runtime ya se
  separaron en módulos con contratos y pruebas. Los cambios integrados hasta
  `7ae3fa2` pasaron CI #812; deploy quedó omitido.
- Esa estimación y el listado de avances de arriba se fijaron antes del lote
  `e651443`; no expresan porcentaje actualizado de tareas u horas restantes. Ese
  lote ya separó política de fallos, limpieza runtime y adaptadores de captura
  del navegador; eliminó el catálogo de frases sin consumidor; pasó sus gates
  locales, LAB-01/LAB-04, Sonar y CI en PR #139. Queda el inventario completo de
  consumidores y pruebas, las eliminaciones respaldadas por evidencia y la
  revisión de fronteras restantes del runner, observer, crawler, ingesta y
  fachadas. El catálogo de frases y su requisito antiguo están eliminados; el
  crawler mantiene su detección actual.
- Revisión local adicional del lote: Core 645/645; Web 249/249; API 199/199;
  Persistencia 300 pasaron y 205 PostgreSQL se omitieron sin una base efímera;
  Worker 904 pasaron y 2 se omitieron. `pnpm quality:check` pasó lint, typecheck,
  tests y builds; el verificador de contratos del laboratorio pasó 17/17. `pnpm
  ci:verify quality` pasó esas fases y detuvo el gate del sandbox con
  `docker_required`. El primer intento se detuvo antes por el symlink de pnpm;
  el worktree temporal quedó ajustado con directorio de estado aislado y la
  repetición confirmó que Docker daemon es el único fallo visible en este gate.
- Primera pasada del inventario de pruebas en `7ae3fa2`: 229 archivos de prueba
  identificados. Los nueve checks de `scripts/` están enlazados a quality,
  preflight o escaneo de imágenes; las suites PostgreSQL están conectadas al job
  dedicado. No se demostró que un test sea prescindible. Playwright solo define
  Chrome escritorio; los casos que cambian viewport móvil no forman aún una
  matriz E2E móvil. Este gap se registra para clasificación, no se borra ni se
  amplía dentro del lote de limpieza runtime.
- `internal-audit-postgres.integration.postgres.spec.ts` usa `grumphya.com` como
  dato de fixture; no se encontró que eso condicione el producto. Las ramas de
  producción con decisiones por ese hostname en API/registro pertenecen a la
  revisión de identidad configurable de P5, no a una eliminación oportunista en
  P4. `COOKIE_CATALOG` sí tiene consumidor y tests. El catálogo de frases de
  política pública se eliminó por decisión del usuario; para informes históricos
  se conserva la compatibilidad de lectura del campo de versión legado.
- La limpieza demostrada y el cierre integrado continúan como trabajo pendiente;
  no se estima su duración hasta completar el inventario de responsabilidades.

#### Corte P4 completado · observadores de visita a política y rechazo

- Contrato previo: [`p4-policy-link-and-rejection-observers-batch.md`](p4-policy-link-and-rejection-observers-batch.md).
- Extraer `runPolicyLinkVisit` y `capturePersistedChoiceState` como módulos
  pequeños, manteniendo sus contratos y condiciones; no dividir `runFlow` en
  este lote.
- Extraídos en `privacy-policy-link-browser-visit.ts` y
  `privacy-rejection-persistence-observer.ts`; la fachada mantiene el orden y
  la composición anteriores. No se modificaron criterios, evidencia pública,
  persistencia ni estados.
- Las pruebas directas y las suites integradas del observer/control de
  proveedores pasan 35/35; Worker typecheck y lint pasan. En el árbol final
  también pasaron `pnpm ci:verify quality`, PostgreSQL efímero (210/210 de
  persistencia y 2/2 del worker), auditoría de dependencias, E2E 7/7,
  Lighthouse (100 en Rendimiento, Accesibilidad y Buenas prácticas en móvil y
  escritorio), coverage y LAB-01/LAB-04 hasta presentación del informe.
- SonarQube Community aislado completó el Quality Gate. Informó 22 rutas LCOV
  sin resolver; queda registrado como aviso no bloqueante para corregir el
  mapeo de cobertura. Trivy 0.76.2 pasó el gate local sobre ocho imágenes de
  aplicación y PostgreSQL 19: no hay hallazgos HIGH/CRITICAL corregibles. El
  informe diagnóstico sin `--ignore-unfixed` conserva 72 hallazgos HIGH/CRITICAL
  sin arreglo en Debian (71 HIGH y 1 CRITICAL). El ensayo de restauración
  PostgreSQL 17→19 pasó y mantuvo intacto el volumen fuente.
- Las puertas locales pasaron antes del push. El commit `7ad84d8` se publicó en
  `refactor/p4-runtime-failure-cleanup`; CI #46629849679 del PR #139 pasó sus
  cinco jobs (quality, PostgreSQL, auditoría de dependencias, imágenes/LAB/
  Trivy y Playwright/Lighthouse). El job de deploy quedó omitido por ser un PR.
  No se hará merge ni deploy durante P4.

#### Lote P4 completado · contratos de perfiles y fallos de probes

- Especificación previa: [`p4-transport-contracts-batch.md`](p4-transport-contracts-batch.md).
- Extraer la lista/validación de perfiles admitidos y el contrato de fallos de
  probes desde el ejecutor. El parser IPC y `runtime-diagnostics.ts` dependerán
  de módulos de contrato pequeños, sin importar la implementación del ejecutor.
- Mantener las tablas de versiones de scanner, fixtures y evaluaciones por perfil
  separadas; este corte no modifica sus valores ni comportamiento.
- Implementados `scan-profile-contract.ts` y
  `transport-v1-probe-failure-contract.ts`. El ejecutor conserva las
  reexportaciones de compatibilidad; protocolo, diagnóstico, IPC y startup
  consumen ahora los contratos pequeños directamente. Se eliminó la validación
  duplicada del parser sin alterar versiones de scanner, fixtures, payloads,
  códigos ni resultados.
- Las pruebas directas de contratos pasaron 25/25; lint y typecheck del Worker
  pasaron. Suite completa del Worker: 941 pasaron, 2 omitidas por casos marcados
  explícitamente. `ci:verify quality` pasó (Core 645, Persistencia 300, Web 249,
  API 199 y Worker 941); `ci:verify postgres` pasó con PostgreSQL 19 efímero
  (Persistencia 210/210 y Worker 2/2). Playwright pasó 7/7; Lighthouse dio 100
  en Rendimiento, Accesibilidad y Buenas prácticas para móvil y escritorio; la
  auditoría de dependencias no encontró vulnerabilidades. Coverage pasó.
- Sonar local no se ejecutó en ese corte: este worktree no tenía
  `.env.sonar.local`, token ni Java 21 en el host. El commit
  `e8fb0325d2c1529282eaa341b86a5997247afc49` se publicó en
  `refactor/p4-runtime-failure-cleanup`; CI #46636137455/#817 terminó verde en
  sus cinco jobs: quality, PostgreSQL, auditoría de dependencias,
  imágenes/LAB/Trivy y Playwright/Lighthouse. El job de deploy quedó omitido por
  ser un PR. No hubo merge ni deploy durante P4.

#### Continuación P4 · limpieza del catálogo de frases (01-12-2026)

- El usuario decidió eliminar `worker/src/data/public-policy-language-catalog.ts`
  y retirar la antigua instrucción que exigía ese catálogo independiente.
  El crawler conserva las reglas que ya ejecutaba; no se modifican frases,
  contadores ni el significado de `pass`/`fail`/`unknown`.
- Los análisis nuevos ya no incluyen `policyLanguageCatalogVersion` y
  `DS-PRIV-04` ya no exige ese campo para completar. Se mantiene la lectura del
  campo legado en el contrato de evidencia y PostgreSQL para que los informes
  históricos sigan siendo compatibles.
- Se actualizaron la guía del criterio, seguridad del scanner, transparencia
  pública y documentación de desarrollo/CI. Prueba explícita de executor confirma
  que la transparencia completa pasa sin emitir la versión de catálogo.
- Validación final del lote: worker/core focalizados 194/194; `pnpm quality:check`
  pasó lint, typecheck, 2.297 tests y builds; `pnpm ci:verify quality` completó
  preflight, contratos LAB 17/17 y validaciones de sandbox; PostgreSQL pasó con
  210/210 pruebas de persistencia y 2/2 de Worker sobre una instancia efímera.
  Playwright pasó 7/7; Lighthouse dio 100 en Rendimiento, Accesibilidad y Buenas
  prácticas en móvil y escritorio (SEO 60 informativo). LAB-01 y LAB-04
  recorrieron las imágenes de este árbol hasta persistir y presentar el informe;
  PostgreSQL 17→19 pasó y conservó intacto el volumen fuente.
- `pnpm ci:verify audit` pasó. Trivy 0.76.2 escaneó ocho imágenes de aplicación
  y PostgreSQL 19 exportadas como archivos, sin montar el socket Docker. El
  resumen con la misma política de gate que CI pasó: no hay hallazgos HIGH o
  CRITICAL corregibles en esas imágenes. El informe diagnóstico de PostgreSQL,
  sin `--ignore-unfixed`, conserva 72 hallazgos HIGH/CRITICAL sin arreglo en
  Debian (71 HIGH y 1 CRITICAL); no se ocultaron ni se usaron para alterar el
  gate autorizado.
- En la primera comprobación de esta sección, SonarQube local quedó pendiente
  porque el host no tenía `.env.sonar.local` ni Java 21. La comprobación se
  completó después en un stack SonarQube Community temporal, aislado en una red
  interna sin puerto publicado ni salida a Internet y sin tocar los stacks de
  `main` o Grumphya. Se analizaron los cinco informes LCOV y el Quality Gate pasó.
  Sonar señaló 20 rutas LCOV que no pudo resolver (la primera fue
  `dist/lighthouse-mobile-profile.js`); queda registrada esa advertencia para
  revisar el mapeo de cobertura, pero no bloqueó el gate. El escaneo Trivy se
  ejecutó sobre tar de imágenes; el socket Docker no se expuso.
- En esa primera comprobación no se hizo push ni CI, y Sonar seguía pendiente;
  el estado final se registra en la sección posterior de adaptadores del
  navegador.

#### Continuación P4 · adaptadores de captura del navegador

- Contrato previo: [`p4-browser-capture-adapters-batch.md`](p4-browser-capture-adapters-batch.md).
- Extracción en curso: `privacy-browser-request-recorder.ts` instala y registra
  solicitudes; `privacy-browser-state-snapshot.ts` captura cookies y claves de
  almacenamiento; `privacy-browser-hostname.ts` normaliza hostnames HTTP(S). El
  observer conserva la secuencia de fases y el ensamblado. El recorder comparte
  su tipo de ledger con la observación de controles de proveedores.
- Las pruebas focalizadas del recorder, snapshots, hostname, observer y controles
  de proveedores pasan 35/35; typecheck y lint del Worker pasan. La suite Worker
  pasó 914 tests y omitió 2. La primera ejecución sandbox de toda la suite falló
  al abrir sockets locales (`EPERM`); la repetición autorizada con acceso local
  pasó íntegra, incluidos sus 17 contratos LAB.
- LAB-01 y LAB-04 pasan con imágenes reconstruidas desde este árbol: el primero
  verificó migraciones y salud de API; el segundo completó la navegación,
  mediciones de privacidad y rendimiento, persistencia y presentación. `pnpm
  ci:verify quality`, `pnpm ci:verify postgres`, `pnpm ci:verify audit`, E2E,
  Lighthouse, coverage y SonarQube local pasan. Sonar analizó cobertura LCOV y
  dejó 20 rutas sin resolver como advertencia. La consulta Docker con elevación
  confirmó que solo siguen activos los tres stacks preexistentes y no quedan
  recursos efímeros de este lote. El commit `e651443` se subió en la rama
  `refactor/p4-runtime-failure-cleanup`; PR #139 ejecutó CI y los cinco jobs
  pasaron (auditoría de dependencias, PostgreSQL, quality gates, imágenes/LAB/
  Trivy y Playwright/Lighthouse). El job de deploy quedó omitido por ser un PR.
  P4 sigue abierto; no se hizo merge ni deploy.

#### Lote P4 en curso · fronteras del crawler de documentos públicos

- Especificación previa: [`p4-public-policy-crawler-boundaries-batch.md`](p4-public-policy-crawler-boundaries-batch.md).
- Extraída la validación estructural de enlaces descubiertos a
  `public-policy-discovered-link-policy.ts`, con pruebas directas de entradas
  válidas, enlaces no canónicos, propiedades extra, prototipos y rutas inseguras.
- El contrato de solicitud/fetch quedó en
  `public-policy-document-fetch-contract.ts`; el crawler conserva
  reexportaciones de compatibilidad. La captura con timeout y clasificación del
  recibo se aisló en `public-policy-explicit-document-fetcher.ts`, con pruebas
  directas de argumentos exactos, resultado, error acotado y timeout.
- Las pruebas focalizadas del crawler y los dos módulos pasaron 57/57. Worker
  lint y typecheck pasaron. `pnpm ci:verify quality` pasó (Core 645,
  Persistencia 300, Web 249, API 199 y Worker 957 (2 omitidas explícitamente); la repetición autorizada con
  loopback pasó tras el sandbox bloquear el servidor HTTP con `EPERM`).
- PostgreSQL 19 efímero pasó Persistencia 210/210 y Worker 2/2; E2E 7/7;
  Lighthouse móvil/escritorio 100 en Rendimiento, Accesibilidad y Buenas
  prácticas; coverage pasó. LAB-01 y LAB-04 pasaron con imágenes construidas
  desde este árbol; LAB-04 confirmó retry, evidencia de privacidad, métricas de
  ambos perfiles, persistencia y presentación. La repetición de PostgreSQL
  17→19 pasó y preservó intacto el volumen fuente.
- Trivy 0.76.2 escaneó como tars las ocho imágenes de aplicación y PostgreSQL
  19, sin montar el socket Docker: el resumen del gate no encontró hallazgos
  HIGH/CRITICAL. SonarQube Community aislado completó el análisis y devolvió
  `QUALITY GATE STATUS: PASSED`; el primer intento fue interrumpido al caer un
  stack temporal y se repitió correctamente con más memoria. Ambos stacks
  temporales y sus secretos fueron eliminados; los stacks preexistentes
  conservaron su estado.
- `git diff --check` pasó. El corte está pendiente de commit/push y CI del PR;
  no se hará merge ni deploy durante P4.
