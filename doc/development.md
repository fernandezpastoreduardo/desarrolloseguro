# Desarrollo local

## Requisitos

- Node.js 26.13.1 (`.nvmrc`) y pnpm 12.10.0.
- Docker Engine/Desktop con Docker Compose.
- Para verificaciones PostgreSQL: instancia local y dedicada de PostgreSQL 19 con pgvector 0.8.7.

Instala dependencias y arranca la aplicación:

```sh
pnpm install
pnpm dev
```

Para ejecutar la pila contenerizada independiente, consulta [Producción](production.md). Compose no publica puertos del host: el frontend se expone solo a través de la red `development-security-ingress` del proxy público; base de datos y API tampoco publican puertos.

## Calidad

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test:postgres` requiere `DS_TEST_POSTGRES_ISOLATED=1` y `DS_TEST_DATABASE_URL` apuntando a un cluster local dedicado. El test puede crear y eliminar bases y roles; no lo dirijas a datos compartidos o de producción.

`scripts/run-development-security-public-audit-lab-01.sh` verifica migraciones y arranque de API con contenedores efímeros. `scripts/run-development-security-public-audit-lab-04.sh` ejercita el recorrido navegador → API → worker → runtime → PostgreSQL → informe con hostnames HTTPS sintéticos, sin interceptiones de API ni salida externa. Requiere las nueve imágenes de producción construidas localmente; acepta sus tags como argumentos en el orden documentado por el propio script. Antes de crear recursos comprueba la paridad (`scripts/lab-04-image-parity.mjs`): cada imagen de la aplicación debe llevar la etiqueta `com.desarrolloseguro.source-tree` igual al árbol git actual de `apps/desarrollo-seguro`, y ese árbol no puede tener cambios sin commitear. Si no coincide o falta la etiqueta (por ejemplo, una imagen construida a mano), el laboratorio falla con el motivo; reconstruye con `scripts/build-production-images.sh` desde el código actual. Antes de crear servicios, consulta las redes Docker existentes y reserva cuatro subredes temporales no solapadas de `10.240.0.0/12`; así puede ejecutarse aunque los pools Docker predeterminados estén agotados. Espera que la UI esté saludable antes de iniciar Chromium y, si falta el campo de auditoría, registra la etapa, estado HTTP, carga del documento, cantidades de diálogos/campos, origen y estado de carga de scripts y clases de errores, sin guardar URL ni contenido. Ante fallo del runner registra solo estado, código de salida y OOM. Cada ejecución usa recursos Docker con etiqueta propia, no publica puertos y los limpia al terminar. CI ejecuta ambos laboratorios antes de permitir deploy.

La imagen de producción `development-security-privacy-browser` actualiza los paquetes Ubuntu de la base Playwright durante la construcción y elimina npm después de esa actualización, junto con sus ejecutables. Trivy analiza la imagen resultante y bloquea vulnerabilidades HIGH o CRITICAL.

Para ejecutar los gates de CI en Linux aislado, construye `Dockerfile` con el objetivo `development`. Esa imagen incluye Bash y OpenSSL, requeridos por los scripts de comprobación y las pruebas de TLS; los tests no necesitan acceso de red para descargar herramientas.

El portal conserva la fachada JSON pública en `apps/desarrollo-seguro/web/src/public-scan-portal/public-scan-contract.ts`. `public-scan-wire-model-policy.ts` contiene los tipos, constantes y primitivas de validación; `public-scan-report-policy.ts` valida reportes, dominios e historial y sus coherencias anidadas. La fachada conserva los exports que ya consumen UI y API, mientras los helpers internos no se exponen. Las pruebas directas cubren los módulos; las del portal y LAB-04 comprueban además el recorrido hasta el informe visible.

Las cinco operaciones HTTP del portal se ejecutan mediante `public-scan-api.ts`, que no depende de React y valida las respuestas con el contrato compartido. `public-scan-polling-controller.ts` gestiona el temporizador, el contador de lecturas y la cancelación del polling. `public-scan-request-controller.ts` coordina la autorización temporal por URL exacta, la deduplicación y el resultado de solicitud/reintento; React conserva los mensajes y la presentación del estado. Las pruebas independientes verifican contratos y controladores; las suites del portal, Playwright y LAB-04 recorren también el flujo integrado.

`scan-progress.tsx` presenta las fases existentes de registro, cola y ejecución del análisis. El portal decide cuál corresponde; el componente conserva los textos y atributos accesibles y no estima un porcentaje. Sus pruebas directas se ejecutan junto con las pruebas del portal.

`internal-audit-summary.tsx` presenta los 14 controles internos compartidos de Grumphya. Mantiene sus textos, grupos, estados, fecha y atributos accesibles; el portal conserva la regla de mostrarlo solo para `grumphya.com`. Sus pruebas verifican el presentador por separado y las del portal comprueban la integración. Este módulo no ejecuta ni evalúa controles.

El resumen del informe separa tres presentadores: `report-certification-status.tsx` muestra la certificación recibida; `privacy-report-summary.tsx` presenta el resumen de privacidad y la evidencia observada; `report-reading-notes.tsx` presenta veredicto, fechas, alcance, historial y metodología. El portal conserva las decisiones de elegibilidad, evaluación y puntuación. Cada presentador tiene pruebas propias y la suite del portal verifica su composición.

El contrato de Rendimiento `DS-QUAL-02` para `domain-v5` comparte un corpus neutral entre Core y persistencia PostgreSQL: `apps/desarrollo-seguro/test-fixtures/domain-v5-performance-contract.json`. Incluye una medición móvil/escritorio completa, un caso parcial con diagnóstico y valores inválidos. Para ejecutar sus comprobaciones junto con las suites completas, usa `pnpm ci:verify quality` y `pnpm ci:verify postgres`; el segundo requiere un PostgreSQL aislado local. La lectura PostgreSQL comprueba también la proyección pública y la conservación de ruta y query. El contrato y sus límites están en [`domain-v5-performance-contract-parity.md`](../agentic-guidelines/desarrollo-seguro/domain-v5-performance-contract-parity.md).

La lectura de informes públicos por ID y del historial está encapsulada en `apps/desarrollo-seguro/persistence/src/public-scan-report-reader.ts`. El `PostgresScanStore` sigue siendo responsable de los trabajos y delega estas consultas al lector; el mapeo y la validación de cada fila permanecen en el parser existente. Las pruebas de consulta son independientes y la suite PostgreSQL verifica los resultados reales.

La lectura del estado público de un trabajo solicitado vive en `persistence/src/public-scan-job-reader.ts`. Este adaptador conserva la consulta elegible (`domain-v5`, `requested`), la asociación con el informe y la exclusión de dominios dados de baja. La fachada delega la lectura; pruebas directas verifican SQL, mapeo y errores, y la suite PostgreSQL cubre el resultado completado y la baja del dominio.

La consulta y proyección del estado público de un dominio vive en `persistence/src/public-scan-domain-reader.ts`. `PostgresScanStore` conserva la validación de URL y la resolución del alias canónico; el lector solo consulta y convierte la fila base. Reutiliza las columnas públicas compartidas del informe, incluido el resumen de auditoría interna. Sus pruebas comprueban parámetros, scope por ruta/query, mapeo y propagación de errores; las pruebas PostgreSQL conservan los casos reales de dominio, informe, alias y perfil.

El transporte Unix local del auditor de processor está aislado en `worker/src/processor-auditor-transport.ts`. Gestiona permisos del socket, framing, límites de bytes, correlación de petición, timeout y cancelación. `ProcessorAuditorClient` conserva la validación de cada respuesta y sus resultados alternativos; el transporte no decide criterios ni estados del informe. Las pruebas independientes cubren ambas operaciones con socket real, fragmentación, respuestas inválidas, permisos, timeout y aborto.

El gate Lighthouse reproducible se ejecuta con `docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .` y `docker run --rm --network none desarrolloseguro-lighthouse:local`. Sirve `/app/` y las páginas de `/desarrollo-seguro/` por HTTPS local con un certificado efímero. `LIGHTHOUSE_STATIC_GATE=informational` permite medir las páginas públicas sin bloquear, solo para diagnosticar. Chromium solo omite el error de confianza para la huella de ese certificado; las comprobaciones HTTPS siguen activas y cualquier solicitud de página a otro origen bloquea el gate.

El servidor local del laboratorio reproduce la negociación gzip que ofrece Caddy en producción para HTML, JavaScript, CSS y otros tipos de texto; deja intactos los recursos binarios. Así el umbral móvil mide bytes comparables con producción sin permitir tráfico externo.

Los errores del observador de Rendimiento dentro del contenedor Chromium se escriben como JSON Lines en `stderr`. LAB-04 y el coordinador reenvían únicamente registros con campos allowlisted (perfil, etapa, clase de error, métricas ausentes y forma del resultado Lighthouse); los mensajes crudos de error y datos de la página se descartan.

Las auditorías `domain-v5` conservan la ruta y la query elegidas, sin fragmento. El worker y el coordinador validan el resultado contra esa misma ruta exacta; un resultado de otra ruta se rechaza. El POST de análisis devuelve el UUID del job y el navegador lo conserva en memoria mientras consulta su estado. El polling usa solo `hostname + jobId`; los informes se leen por `ds_scan_runs.job_id`, sin asociar fallos ni resultados de otra ruta. El identificador no contiene la URL ni la huella de esta.

El mensaje técnico de error y el botón de reintento solo se muestran si ese job termina en un error técnico antes de publicar un informe. Un criterio legal incumplido, desconocido o incompleto forma parte del informe y no se convierte en ese error genérico. Tras recargar la página no se conserva un jobId terminal: se muestra el informe disponible y se puede iniciar una nueva revisión.

Para el flujo TDD y el análisis estático privado con SonarQube local, consulta [Desarrollo guiado por pruebas](test-driven-development.md) y [SonarQube Community Build local](sonarqube-local.md).

El workspace fija mediante overrides varias dependencias transitivas de herramientas de
desarrollo con parche de seguridad: `cross-spawn` 7.1.1 (ESLint; GHSA-ghv9-86vm-4v8m y
GHSA-w3gc-668g-rf8f), `vite` 7.3.8 (vitest y la web; GHSA-p4f5-76q4-ffq7, ejecución remota en
el servidor de desarrollo expuesto a la red), `semver` 6.3.2 solo para la rama 6 (Babel) y
`node-forge` 1.4.4 (scanner de SonarQube). La auditoría con el registro actualizado se ejecuta
con `pnpm ci:verify audit`.

## Evidencia temporal del consentimiento

El worker ejecuta contextos Chromium limpios e independientes para la carga inicial, aceptar y rechazar. Cada flujo conserva snapshots de cookies (nombres, dominio y atributos) y claves de almacenamiento antes de elegir e inmediatamente después de la acción; aceptación y rechazo capturan también una instantánea tras recargar. La respuesta pública expone por separado cantidad total, cantidad coincidente con el catálogo y hasta tres ejemplos de cookies coincidentes por etapa. No conserva valores de cookies ni de almacenamiento.

La captura del navegador mantiene las llamadas de Playwright en `privacy-browser-observer.ts`; `privacy-browser-snapshot-projection.ts` normaliza y limita los metadatos y determina la completitud sin acceder al navegador. El adaptador de proceso `docker-process-adapter.ts` concentra el ciclo de vida de cada comando Docker, sus límites de salida y eventos de diagnóstico allowlisted. `docker-runtime-coordinator-runner.ts` mantiene la selección de comandos y la orquestación de jobs y limpieza. Las pruebas directas de ambos módulos y las suites de fachada cubren sus límites; LAB-04 verifica el flujo integrado hasta el informe presentado.

La cronología de red separa la fase en que empezó cada solicitud de la fase en que recibió respuesta y terminó. Registra tiempos monotónicos para el clic de consentimiento y el inicio de la recarga, URL sin credenciales, query ni fragmento, host, método, tipo de recurso, estado HTTP, bloqueo efectuado por el auditor y nombres de cookies enviadas o recibidas; no registra cuerpos. Los segmentos de ruta que parecen identificadores se redactan. Se limita a 30 solicitudes por contexto y a 50 cookies/claves por snapshot; marca incompleta la evidencia correspondiente si alcanza un límite.

La evaluación pública muestra recuentos y el estado de cada fase. Una cookie solo se atribuye a un servicio cuando la regla versionada exige y recibe la corroboración indicada; el catálogo incluye finalidad, categoría y fuente oficial. Las señales Clarity y Fullstory pueden clasificarse como mapas de calor, pero por sí solas no acreditan venta o reutilización de datos. Después de recargar el flujo de rechazo, el worker cierra el permiso de escritura y abre el panel de preferencias sin guardar cambios. Solo lee interruptores de una vista identificada por «Preferencias/Configurar» o por un control «Guardar», nunca casillas genéricas de la página. `phaseEvidence.rejectionChoiceEvidence` registra los proveedores identificados, sus estados y el resultado: `rejected` solo cuando todos los controles visibles están identificados y desactivados; `not_rejected` si alguno sigue activado; `unknown` si la interfaz no permite una lectura completa. El campo legacy `rejectionPersistedAfterReload` sigue igual para conservar el informe vigente y no sirve como prueba jurídica; la mera desaparición del aviso no demuestra la persistencia del rechazo.

## Redirecciones HTTP/HTTPS

Las sondas siguen redirects solo entre el hostname enviado a auditoría y su alias literal con prefijo `www.`. Aplican los mismos límites de ruta, puerto, DNS, TLS y egress a cualquier dominio. La evidencia de canonicalización permanente 301/308 se genera y expone de forma genérica; la identidad y el historial de informes siguen siendo independientes por hostname, salvo la regla propia de Grumphya.

## Hallazgos LSSI separados

El worker calcula `legalCookieFindings` fuera de `privacyAssessment`. La primera regla detecta cookies identificadas por reglas técnicas de alta confianza en el flujo limpio antes de cualquier elección; la segunda detecta nombres de cookies atribuibles que se envían, reciben o permanecen en el inventario inmediatamente después del clic explícito en «Rechazar» y después de recargar. Los hallazgos incluyen fase, tiempo monotónico, nombre y dominio de la cookie, proveedor, regla de atribución, hosts correlacionados, artículos LSSI, órgano competente y máximo legal de 30.000 € para la infracción leve del artículo 38.4.g. No incluyen valores de cookie. La tarjeta Legalidad presenta estos hallazgos aunque otro control técnico no haya podido completarse.

La matriz y el criterio de atribución están en [Auditoría jurídica de cookies](../agentic-guidelines/desarrollo-seguro/legal-cookie-audit.md). El campo se conserva en una tabla inmutable propia y se entrega como dato independiente en la respuesta del informe. No cambia puntuaciones, la respuesta de informes ya guardados, ni la presentación visual actual. Un resultado vacío significa que este slice no halló una cookie que cumpla sus reglas observacionales; no afirma cumplimiento general.

La representación de esos hallazgos está aislada en `web/src/public-scan-portal/legal-cookie-findings-section.tsx`. El componente recibe hallazgos ya evaluados y muestra sus hechos, preceptos, autoridad, máximo legal y fuentes oficiales; no decide si una cookie incumple ni calcula resultados. Su prueba independiente y la suite del portal verifican tanto la presentación aislada como su integración en el informe.

El inventario de cookies por primera visita, rechazo y aceptación está aislado en `web/src/public-scan-portal/privacy-cookie-audit-section.tsx`. Sus pruebas verifican recuentos, cookies catalogadas y sin clasificar, fuentes oficiales, etapas sin captura, inventarios incompletos y listados truncados. El componente solo presenta la evidencia recibida; no evalúa cookies ni cambia estados.

El acceso inicial a información legal se presenta en `web/src/public-scan-portal/first-entry-policy-access-section.tsx`. Recibe el estado ya evaluado y representa el aviso de consentimiento, el enlace y la visita al documento, con inventarios y almacenamiento observados. No aplica reglas jurídicas ni modifica la evaluación.

La comparación de servicios externos se representa en `web/src/public-scan-portal/public-service-comparison-section.tsx`. Presenta servicios observados y declarados, documentación oficial, dominios no atribuidos y contradicciones legales ya evaluadas. No clasifica proveedores ni determina si existe un incumplimiento.

La transparencia de los procesadores backend se representa en `web/src/public-scan-portal/processor-transparency-section.tsx`. Agrupa productos por proveedor y presenta las declaraciones, propósitos, enlaces de privacidad, comparaciones y dominios observados sin atribución que recibe del informe. No adquiere inventarios ni evalúa cumplimiento. Las pruebas directas cubren inventario vacío, declaraciones incompletas, agrupación y comparación incrustada; la suite del portal comprueba su ubicación y visibilidad.

El historial público de informes se representa en `web/src/public-scan-portal/public-report-history-section.tsx`. Recibe el historial cargado, conserva el orden de la API y enlaza cada identificador a su informe. `public-date-format.ts` comparte el formato de fecha en español y zona de Madrid con el resto del portal. Las pruebas cubren estados, etiquetas, enlaces y fechas sin cambiar la persistencia ni los informes.

El bloque fallback de transparencia de políticas se representa en `web/src/public-scan-portal/public-policy-transparency-section.tsx`. Presenta el resumen ya evaluado para los ocho motivos posibles y solo se muestra cuando no hay una comparación detallada de servicios externos. No cambia la prioridad, la evaluación ni los datos del informe.

El anillo de puntuación por categoría se presenta en `web/src/public-scan-portal/category-score-ring.tsx`. Recibe la nota, cobertura y banda ya calculadas por el portal; mantiene las etiquetas accesibles y los atributos que usan los estilos. `use-reveal-on-view.ts` comparte y prueba la animación al entrar en pantalla. Estos componentes no evalúan criterios ni modifican puntuaciones.

La rueda de valoración global se presenta en `web/src/public-scan-portal/global-score-ring.tsx`. Recibe la nota y el estado global ya calculados, y representa su SVG, su etiqueta accesible y su banda visual. No determina la nota ni altera los estados `scored`, `review` o `not_available`.

El contenedor accesible del detalle de cada categoría está en `web/src/public-scan-portal/category-details-dialog.tsx`. Gestiona el foco, Escape, el clic en el fondo y el bloqueo/restauración del scroll; el portal conserva dentro los criterios, textos y evidencias del informe. La prueba independiente cubre ese comportamiento y la suite del portal verifica la integración.

Los gráficos que resumen los cuatro estados de evaluación se presentan en `web/src/public-scan-portal/beta-evaluation-charts.tsx`. Reciben los recuentos del portal y calculan solo la representación proporcional; no deciden estados ni cambian el significado de «No aplica». La prueba independiente comprueba los gráficos y sus etiquetas accesibles, y la suite del portal valida su integración.

El encabezado de valoración se compone en `web/src/public-scan-portal/report-evaluation-header.tsx`: recibe la nota global, el resumen calculado de Ética, el texto de resultado y los criterios ya evaluados. Solo presenta esos datos junto con los componentes del anillo y los gráficos beta; sus pruebas independientes y la suite del portal verifican las salidas visibles.

Las tarjetas de Legalidad, Privacidad, Seguridad y Rendimiento se presentan en `web/src/public-scan-portal/report-category-card.tsx`. El portal prepara y entrega las etiquetas, notas, progreso, evidencias, perfiles de rendimiento y hallazgos legales; la tarjeta representa esos datos y mantiene sus estados accesibles y el botón de detalle. Sus pruebas directas y la suite del portal verifican la tarjeta y su integración. No evalúa criterios ni recalcula puntuaciones.

El almacén de sellos verificables está aislado en `persistence/src/report-badge-store.ts`. Gestiona las consultas PostgreSQL para emitir, verificar, revocar y resolver alias; `PostgresScanStore` conserva sus métodos públicos y delega en él. Las pruebas unitarias del adaptador comprueban consultas, parámetros y estados; las pruebas PostgreSQL del almacén verifican el recorrido con la base de datos aislada. Esta extracción conserva las reglas y respuestas existentes.

La proyección y validación de la certificación pública están en `persistence/src/public-beta-certification-reader.ts`. Comparte los cinco campos `beta-0.1` entre las consultas de dominio e informe y valida sus filas antes de exponerlas; no decide elegibilidad ni cambia el ciclo de vida. Sus pruebas directas cubren proyección, ausencia, filas válidas e inválidas; la suite PostgreSQL conserva la comprobación integrada del ciclo de certificación.

El ciclo de leases de los trabajos PostgreSQL está aislado en `persistence/src/scan-job-lease-store.ts`: progreso, claim, recuperación de leases vencidos, renovación y fallo/reintento. Los tipos compartidos viven en `scan-job-lease-contract.ts` y se reexportan desde `scan-store.ts`, conservando el API público sin dependencia circular entre fachada y adaptador. `PostgresScanStore` delega esas operaciones. La admisión PostgreSQL vive en `scan-admission-store.ts` e incluye alta de dominio, admisión de trabajos nuevos, solicitudes bajo demanda y URLs exactas; `scan-admission-contract.ts` conserva los tipos públicos reexportados. Estos adaptadores mantienen SQL, parámetros, validaciones y resultados existentes. Las pruebas propias cubren consultas, parámetros y diagnósticos; la suite PostgreSQL verifica los ciclos reales.

La composición de estado público de dominios y alias está en `persistence/src/public-scan-domain-resolution.ts`. `PostgresScanStore` mantiene su API y delega en `PublicScanDomainResolver`; este recibe una lectura base inyectada y conserva la validación de URL, los alias verificados por evidencia HTTP vigente, las cadenas de redirección y el comportamiento ante destinos ausentes. No consulta PostgreSQL ni introduce reglas de clientes. Sus pruebas unitarias cubren el contrato y las pruebas PostgreSQL conservan los casos de alias sintético y Grumphya.

LAB-04 registra marcadores `LAB-04_STAGE` por etapa de creación del contenedor y
del runner de navegador para distinguir arranque de Chromium, navegación, preflight SSRF, admisión de retry,
polling y presentación del informe. Los fallos usan códigos normalizados y no
incluyen URL, query, hostname, contenido de página ni del informe. El resumen de
la base de datos omite también la URL de destino.

La espera del contenedor del navegador distingue `created` y otros estados
transitorios de una salida terminal. Así no se confunde la carrera entre la
creación y el arranque de Docker con un fallo real; si `docker run` finaliza antes
de emitir la señal esperada, LAB-04 conserva el diagnóstico y falla.

## Identidad visual pública

Las páginas informativas y el portal `/app/` comparten el logotipo SVG local,
los tokens Sass de color, tipografía y espaciado, y no cargan recursos de
terceros. El portal mantiene su modo oscuro y sus estados de análisis, pero su
encabezado enlaza con la misma navegación pública. Las transiciones se
desactivan cuando el navegador solicita movimiento reducido.

Las quince páginas estáticas ofrecen en la navegación un selector accesible de
tema claro/oscuro. El modo claro es el predeterminado y no crea una cookie; una
elección explícita se conserva entre páginas mediante `ds-theme`. El aviso
informativo de cookies se comparte entre las páginas estáticas y `/app/`, con
persistencia en la cookie propia `ds-first-entry-notice-dismissed`. Los
atributos y finalidades de ambas cookies se detallan en la [política de
privacidad y aviso inicial](development-security-privacy-policy.md).

La finalización de informes PostgreSQL está aislada en `persistence/src/scan-report-writer.ts`. El adaptador valida y sanea el resultado, y llama a la misma función atómica de base de datos; conserva los campos, el orden y la serialización, y traduce la pérdida de lease al mismo error que consume el Worker. `PostgresScanStore.completeScan` conserva su firma y delega en el escritor. Las pruebas directas verifican la llamada SQL y sus parámetros, los rechazos previos a escritura, el identificador generado y el error de lease; las pruebas PostgreSQL siguen verificando la persistencia integrada de informe y evidencias.

El mapeo y la validación de filas públicas PostgreSQL están aislados en `persistence/src/public-scan-row-parser.ts`. Este módulo puro conserva la forma del informe, los valores opcionales, el filtrado de evidencia pública, los diagnósticos y la restricción del resumen interno a Grumphya. `scan-store.ts` conserva las consultas SQL y la resolución de alias. Las pruebas directas del parser, las de fachada y la suite PostgreSQL verifican que informes y estados de dominio y trabajo mantienen sus resultados.

La configuración del proyecto fija Node/pnpm en `package.json`, `.nvmrc` y `pnpm-lock.yaml`. CI usa las mismas versiones.

El portal extrae tres presentadores de interacción: `domain-search-form.tsx`
representa la búsqueda y delega valor y envío al portal; `analysis-request-panel.tsx`
presenta autorización, estado y reintento recibidos; `aspect-progress.tsx`
representa las fases de progreso recibidas. Sus pruebas directas cubren estados,
etiquetas y accesibilidad; `public-scan-portal.tsx` conserva las decisiones y la
orquestación.

En el Worker, `scan-job-failure-diagnostics.ts` valida y presenta los códigos
categóricos allowlisted de fallos; el processor mantiene la orquestación y las
transiciones. `provider-documentation-evidence-reader.ts` lee y proyecta hechos,
receipts y documentos oficiales del catálogo; la comparación y evaluación jurídica
permanecen en `provider-documentation-assessment.ts`.

En Persistencia, `provider-catalog-snapshot.ts` contiene canonicalización,
checksum, parseo y validación de snapshots del catálogo de proveedores.
`provider-discovery-input-policy.ts` valida y normaliza entradas de descubrimiento;
`provider-discovery-facts-policy.ts` construye y combina hechos, evidencias y
documentos. `provider-catalog-store.ts` mantiene las consultas, transacciones,
reintentos y decisiones de refresco, coordina ambas políticas y reexporta sus
tipos públicos. Las pruebas unitarias cubren cada política; la suite PostgreSQL
aislada recorre el registro y la lectura del catálogo descubierto con las
funciones SQL reales.

El lote P4 de diagnósticos de rendimiento separa tres transformaciones puras:
`core/src/scan-performance-diagnostics.ts` resume diagnósticos seguros por
perfil; `worker/src/privacy-observation-status.ts` determina si la captura de
privacidad está completa; y
`web/src/public-scan-portal/performance-report-summary.ts` calcula y presenta
las métricas recibidas. Sus pruebas específicas conservan la evidencia, estados,
puntuación y presentación existentes; estos módulos no cambian la política ni
las mediciones.

En Core, `scan-hostname-redirect-evidence.ts` valida la identidad de redirects
entre el hostname auditado y su alias `www`; la política de ingestión conserva
la orquestación y su contrato. En API, `public-scan-request-policy.ts` contiene
las normalizaciones de URL/hostname/job ID y la comprobación estricta de
autorización; el servicio sigue manejando los endpoints y la admisión. En
Persistencia, `provisioning-sql-helpers.ts` comparte el escape de identificadores
y literales SQL y la validación del nombre de base; los provisioners conservan
el SQL y las transacciones. Cada módulo tiene pruebas directas y las suites
existentes comprueban su integración.

En Worker, `runtime-docker-diagnostics.ts` concentra la clasificación y
redacción segura de diagnósticos Docker; el runner decide cuándo ejecutarlos y
registrarlos. En Web, `report-criterion-copy.ts` concentra las etiquetas,
explicaciones y resultados legibles de criterios, y
`report-evidence-format.ts` centraliza etiquetas y formato de valores técnicos.
Las suites propias y las suites integradas conservan los mismos fallbacks y
textos visibles.

El build de producción del Worker usa `worker/tsconfig.build.json` para emitir
solo módulos de runtime; especificaciones y fixtures permanecen en el árbol de
fuentes para las pruebas y no se copian a `dist`.

El coordinador Docker conserva la orquestación de cada sesión en
`worker/src/docker-runtime-coordinator-runner.ts`. Los argv endurecidos de
executor, broker, navegador y CLI están en
`worker/src/runtime-container-arguments.ts`; las operaciones de socket/readiness
de broker y proxy están en `worker/src/runtime-egress-lifecycle.ts`. Las pruebas
unitarias verifican estas fronteras sin Docker; la suite del coordinador y
LAB-04 verifican su integración y la limpieza final.

El lote P4 de diagnósticos e input extrae en Core las etiquetas seguras de errores
TLS (`scan-tls-diagnostic-copy.ts`), en Worker los timeouts del comando executor
(`executor-timeout-policy.ts`) y en Web la adición del esquema HTTPS por defecto
(`target-url-input.ts`). Las fachadas conservan los mismos textos, límites y URL
resultante; cada módulo tiene pruebas directas y las suites de paquete verifican
la integración.

El lote P4 de parsers y políticas separa en Core la validación del scope exacto
`domain-v5` (`domain-v5-scope-policy.ts`), en API el parseo de cuerpos y token
Bearer del sello (`report-badge-request-policy.ts`), y en Persistencia la
interpretación de la fila de admisión (`scan-admission-result-parser.ts`). Las
fachadas conservan respectivamente la ingestión, los endpoints y las consultas
SQL/transacciones; cada parser tiene pruebas directas y las suites de cada capa
verifican su integración.

El siguiente lote separa tres reglas puras: `public-domain-state.ts` determina
el estado público con la precedencia existente; `browser-progress-message.ts`
valida la forma actual del mensaje de progreso de Chromium; y `scan-state-copy.ts`
presenta los mismos textos de estado y fallo. Sus fachadas conservan las
respuestas, el protocolo y la interfaz.

La evaluación de privacidad mantiene `privacy-assessment-builder.ts` como
orquestador de criterios. `privacy-observation-matching.ts` agrupa la
normalización y coincidencia de evidencias; `privacy-evidence-projection.ts`
construye las proyecciones públicas de evidencia y fases de cookies; y
`privacy-observed-services.ts` proyecta los servicios observados. Estas
extracciones conservan los estados, reglas, puntuaciones y payloads existentes.

El crawler de documentos públicos mantiene `collectPublicPolicyEvidence` como
orquestador. `public-policy-response-policy.ts` decide cómo interpretar
respuestas y recibos según el tipo de documento; `public-policy-crawl-budget.ts`
aplica los límites de tiempo, páginas, solicitudes y bytes; y
`public-policy-outcome-policy.ts` conserva la precedencia del resultado global.
Las tres políticas tienen pruebas directas y mantienen los resultados previos.
Las expresiones para localizar menciones de destinatarios y finalidades forman
parte de las reglas del crawler; no existe un catálogo de frases separado ni
se emite una versión de catálogo en informes nuevos.

La observación de privacidad mantiene navegación y captura en
`privacy-browser-observer.ts`; `privacy-observation-result-policy.ts` decide
la selección de enlaces iniciales y la cobertura de controles de proveedor.
`privacy-public-browser-evidence.ts` compone proyecciones independientes:
`privacy-check-projection.ts` prepara los controles de cookies y rastreadores,
y `privacy-performance-check-projection.ts` prepara las métricas de rendimiento.
Estas fronteras preservan los checks y la evidencia ya publicados, sin cambiar
la navegación ni los criterios.

La presentación de criterios de Privacidad se concentra en el módulo puro
`web/src/public-scan-portal/privacy-criterion-presenter.ts`: adapta estados y
evidencias ya evaluados a las etiquetas visibles y conserva la puntuación
recibida, sin recalcularla. En Worker,
`privacy-vendor-controls-observer.ts` inspecciona y desactiva controles
individuales de proveedores en Chromium; la fachada
`privacy-browser-observer.ts` mantiene la secuencia general, el presupuesto, los
permisos de navegación y la composición de la evidencia. Ambos módulos tienen
pruebas independientes y sus fachadas se cubren en las suites integradas.

El lote P4 runtime/rendimiento separa la adaptación de respuestas no confiables
en `runtime-executor-response-adapter.ts` y las reglas de sanitización y estado
de `DS-QUAL-02` domain-v5 en `domain-v5-performance-ingestion-policy.ts`.
`docker-runtime-coordinator-runner.ts` mantiene las sesiones, fases y diagnósticos;
`scan-ingestion-policy.ts` conserva la sanitización general. Las pruebas directas
y el recorrido integrado mantienen el scope exacto, la evidencia y los resultados
previos del informe.

El contrato de ingesta de Core se divide en `scan-profile-contract-policy.ts`
(perfiles, allowlists y cobertura), `scan-evidence-sanitizer.ts` (campos y valores
seguros) y `scan-check-result-policy.ts` (estado, resumen y limitación). La
fachada `scan-ingestion-policy.ts` conserva el orden de validación, los códigos
de error y la orquestación, incluida la precedencia de `domain-v5`. Las pruebas
modulares cubren cada contrato; la suite de fachada y LAB-04 comprueban la
integración y el informe final.

El coordinador runtime mantiene la secuencia de ejecución y cierre en
`worker/src/docker-runtime-coordinator-runner.ts`. `runtime-failure-policy.ts`
asigna códigos acotados, conserva diagnósticos existentes y trata los abortos;
`runtime-resource-cleanup.ts` encapsula los reintentos de Docker y la espera del
cierre del proceso. Un fallo al retirar un recurso activo —incluida la red
privada— debe llegar al resultado terminal, mientras que los recursos ya
ausentes cuentan como limpieza completada. Las pruebas unitarias de estas reglas
y la fachada del coordinador pasaron; la validación Docker/LAB-04 de este lote
queda pendiente de un daemon local activo.

## Hooks de Git

`pnpm install` activa los hooks de `.husky/` (`core.hooksPath`). Al hacer commit se ejecutan lint, typecheck, tests y build solo de los paquetes que has tocado y de los que dependen de ellos; si tocas scripts, Dockerfile, lockfile o workflows se ejecuta `pnpm quality:check` completo, y un commit solo de documentación no ejecuta nada. Al hacer push se ejecuta siempre `pnpm migrations:check`. Ejecuta `pnpm quality:check` completo salvo que el commit que empujas ya haya pasado ese gate completo al hacer commit (ver «Sello de gate» más abajo), así que las pruebas siguen pasando antes de que el código salga de tu máquina y no se repiten sin motivo. Para saltarte un hook en un caso excepcional puedes usar `--no-verify`, pero el CI sigue aplicando todos los gates.

### Sello de gate: el push no repite quality:check

Cuando un commit con cambios de código o configuración pasa `pnpm quality:check` completo en el pre-commit, el hook escribe un sello en la carpeta común de Git (`.git/ds-gate-stamps/`, compartida por tus worktrees y fuera del árbol de trabajo). Al hacer push, si cada commit que empujas tiene un sello válido, el hook omite `quality:check` y muestra `sello válido para el árbol …`. `pnpm migrations:check` siempre se ejecuta.

- El sello vale para el **árbol** exacto del commit. Un amend que solo cambia el mensaje lo mantiene; un rebase que cambia el contenido, no.
- Un commit que solo toca un paquete (alcance parcial) escribe un **sello parcial**: lint, typecheck, test y build de ese paquete y sus dependientes pasaron en el commit. Su push omite `quality:check` solo si el diff del push, contra `origin/main` (o contra la rama remota si ya existe), toca únicamente los paquetes del sello. Nunca se acepta para `main` ni para ramas `integracion/*`: en esos casos se ejecuta el gate completo. Un commit solo de documentación no escribe sello.
- Se invalida si cambia el lockfile, un `package.json`, o cualquier fichero de los hooks y del gate, porque cambia la huella. También caduca a los 7 días.
- Si un test de un paquete falla solo por **timeout** (el mensaje de Vitest `Test timed out` o `Hook timed out`), el gate repite ese fichero aislado una vez. Si pasa, la salida muestra `repetido en aislado: <fichero>: pasó` y el sello lo registra en `isolatedRetries`. Si falla otra vez, o si hay cualquier fallo de aserción u otro error, el gate falla sin repetir nada.
- Si el sello falta, está corrupto o no es válido, el push ejecuta `pnpm quality:check` como antes y te dice el motivo.
- `--no-verify` no escribe sello, y el push ejecuta el gate completo.
- Si un `git push` de más de unos minutos se corta (`exit 141` o reset de SSH) mientras el hook ejecuta el gate, usa `GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=200 -o TCPKeepAlive=yes" git push …`. Es un ajuste del cliente local; no cambia los hooks ni el CI.

La especificación y los casos de borde están en [`agentic-guidelines/desarrollo-seguro/git-hooks.md`](../agentic-guidelines/desarrollo-seguro/git-hooks.md).

### Los hooks no instalan dependencias

Los hooks cargan `scripts/hook-pnpm-environment.sh`, que fija `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=error`. Así, si `node_modules` no coincide con el lockfile o falta, el hook **falla** con `Run "pnpm install"` y no instala nada. Ejecuta `pnpm install` tú, en tu checkout, y vuelve a hacer el commit o el push. CI, `pnpm` a mano y el resto de comandos conservan el comportamiento por defecto.

### Semáforo de suites pesadas

Varios worktrees o agentes pueden lanzar hooks a la vez y saturar el equipo (vitest y Chromium compiten por los núcleos y las pruebas fallan por timeout). Para evitarlo, la parte pesada de ambos hooks (typecheck, test, build y `quality:check` completo) se ejecuta dentro de una plaza de un semáforo común a toda la máquina:

- Las plazas son directorios en una carpeta fija de tu usuario, igual para todos los worktrees y agentes de la máquina: `~/Library/Caches/ds-heavy-gate` en macOS y `${XDG_CACHE_HOME:-~/.cache}/ds-heavy-gate` en otros sistemas. No depende de `TMPDIR`, así que un agente con su propio `TMPDIR` comparte el mismo semáforo. Por defecto hay **3** plazas.
- Para usar otra carpeta, define `DS_HEAVY_GATE_DIR` con una ruta absoluta; debe ser la misma para todos los procesos que quieras limitar juntos. Las plazas de la carpeta antigua de `TMPDIR` se ignoran y caducan solas.
- Cambia el número con `DS_HEAVY_GATE_SLOTS`, por ejemplo `DS_HEAVY_GATE_SLOTS=2 git commit ...`.
- Si todas las plazas están ocupadas, el hook muestra `esperando plaza de suite pesada (n/N)` y espera con backoff. El tiempo máximo de espera es de 45 minutos y se configura con `DS_HEAVY_GATE_TIMEOUT_MS` (milisegundos). Al agotarlo el hook falla con un mensaje claro y **no ejecuta la suite sin plaza**.
- Una plaza se libera siempre al terminar el hook, aunque falle o se interrumpa. Las plazas de procesos muertos, o de más de 6 horas, se recuperan solas.
- `DS_HEAVY_GATE_DISABLED=1` salta el semáforo de forma explícita; úsalo solo cuando sepas que no hay otras suites en marcha.

El módulo es `scripts/heavy-gate.mjs`; puedes envolver cualquier comando con `node scripts/heavy-gate.mjs -- <comando> [argumentos]`.


## Ramas, fusión y worktrees

Varias personas y agentes trabajan a la vez en worktrees del mismo repositorio. Para que no se pisen:

- **No uses `git stash`.** La lista de stashes es común a todos los worktrees: un `git stash pop` en otro worktree aplica un stash ajeno. Para guardar trabajo a medias, haz un commit WIP en una rama propia.
- **`core.hooksPath` debe valer exactamente `.husky`.** Compruébalo con `node scripts/check-hooks-path.mjs` (también lo ejecuta `scripts/ci-preflight.sh`). Si no coincide, corrígelo en el checkout principal con `git config core.hooksPath .husky`. Un worktree puede probar sus hooks con `git -c core.hooksPath=<worktree>/.husky commit`.
- **Fusión de PR.** Un PR agrupa un lote pequeño de 3 o 4 cambios coherentes. Fusiónalo con `scripts/ds-safe-merge.sh N`: solo fusiona si la CI de la cabeza del PR está verde sobre la base actual de `main`; si `main` avanzó, relanza la CI cerrando y reabriendo el PR (código de salida 2). Tras fusionar, `scripts/ds-sync-main.sh` pone `main` al día con `origin/main` (solo avance rápido y sin cambios sin confirmar).

La especificación de estas reglas está en [`agentic-guidelines/desarrollo-seguro/git-hooks.md`](../agentic-guidelines/desarrollo-seguro/git-hooks.md).
