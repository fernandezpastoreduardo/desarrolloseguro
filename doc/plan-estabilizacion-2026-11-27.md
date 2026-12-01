# Propuesta de estabilización del proyecto

Actualizado el 29 de noviembre de 2026. P0 y P1, y los fixes de bugs P2 acordados,
están integrados en `main` y el deploy autorizado pasó sus comprobaciones post-deploy.
LAB-01 y LAB-04 pasaron localmente y en CI con artefactos del mismo SHA. La
recuperación general de jobs/leases huérfanos queda diferida.
Estado e informe se correlacionan por UUID de job, sin guardar URL o hash en la fila
del job tras finalizar; los informes persisten la ruta y query auditadas conforme al
alcance aprobado.

La revisión encontró causas verificables para varios defectos: el reintento puede
salir sin enviar una solicitud; fallos tardíos pueden borrar evidencia de cookies;
los perfiles incompletos pierden métricas válidas y su diagnóstico se reemplaza
durante la ingesta. También confirmó que la integración de clientes depende de
nombres concretos en varias capas y que los E2E actuales sustituyen la API.

Por eso un workflow verde no acredita todavía el recorrido de un usuario que
solicita una auditoría pública nueva. El último despliegue pasó sus comprobaciones,
pero estas no ejercían todos los comportamientos que el producto promete.

## Orden propuesto

| Paquete | Resultado que debe entregar |
| --- | --- |
| P0 · Baseline | Completada: gates, hooks, cobertura, Sonar local y laboratorio definidos |
| P1 · Laboratorio real | Integrada en `main`; LAB-01 y LAB-04 pasaron localmente y en CI con artefactos del mismo SHA; deploy y comprobaciones post-deploy aprobados |
| P2 · Recuperación | Fixes acordados integrados y desplegados: retry, progreso, evidencia/métricas parciales y error ligado al job. La recuperación general de jobs/leases huérfanos queda diferida |
| P3 · Contratos | Esquemas canónicos y políticas fuera de React; validación de escritura/lectura y compatibilidad |
| P4 · Módulos y limpieza | Categorías independientes, repositorios pequeños y retirada demostrada de código/tests sustituidos |
| P5 · Clientes | Alta por identidad y capacidades; DesarrolloSeguro auditado con el mismo contrato que otros clientes |
| P6 · Sonar y deuda | Hallazgos corregidos y hotspots revisados; sin exclusiones para fabricar un gate verde |
| P7 · Entrega | Artefacto probado igual al promovido, comprobación previa al tráfico y rollback verificado |

Sonar y la preparación de la entrega segura empiezan en P0 y acompañan los demás
paquetes. El primer despliegue de recuperación requiere laboratorio y correcciones
verificados, más comprobación previa y procedimiento de recuperación. No hace falta
esperar a terminar todo el refactor para recuperar el servicio.

Se propone pausar nuevas features mientras se estabiliza el recorrido. Cada paquete
se divide en tareas pequeñas; este documento no autoriza una reescritura de una vez.
Los cambios de criterios, notas o significado del informe necesitan aprobación
expresa previa. Se mantiene la filosofía de infracciones legales demostradas.

## Qué cambia en las pruebas

Los tests se organizan por comportamiento y riesgo, no por nombres de dominios ni
por número de aserciones. El laboratorio genera hostnames diferentes y comprueba
una URL nueva, reintento, cookies en las tres fases, páginas sin cookies o con
cookies técnicas, terceros lentos, límites, redirecciones y errores de adquisición
y persistencia. La UI debe mostrar el resultado y recuperarse sin recarga.

Las unitarias cubren reglas puras; integración cubre contratos, permisos y SQL;
el navegador recorre API/worker/runtime reales sobre artefactos construidos.
Los sitios públicos pueden servir de contraste adicional, sin convertirse en
excepciones de código ni en la única puerta de entrega.

Un archivo sin cobertura no se elimina por ese motivo. Primero se comprueban sus
consumidores y su función. Un test no conectado se revisa antes de borrarlo; pueden
faltar precisamente las pruebas que deberían estar ejecutándose.

El plan técnico y los criterios de aceptación de cada paquete están en
[`stabilization-and-modularization-plan.md`](../agentic-guidelines/desarrollo-seguro/stabilization-and-modularization-plan.md).

La reproducción inicial de P1 encontró que el click en «Volver a solicitar análisis»
no enviaba una segunda solicitud. La suite de cobertura de P0 pasó 1.422 pruebas y
omitió 191, incluidas 190 de persistencia. La regresión ahora verifica el retry real.

El navegador también mostró que el E2E anterior pasa sin pulsar el retry. Se añadió
una regresión que ahora pulsa y verifica el segundo POST y la recuperación sin
recargar; pasó con el fix. Ya existe una fixture HTTPS de prueba con hostname por
corrida, SNI/Host exactos, query preservada, cookie analítica sintética, recurso
demorado y listener HTTP opcional. Los adaptadores de laboratorio limitan DNS y
conexión al hostname sintético y al servicio fixture; no alteran el scanner ni la
política SSRF de producción. Sus contratos pasan 10/10 pruebas y se incorporaron al
test del worker. Se añadió `scripts/run-development-security-public-audit-lab-01.sh`
para la composición inicial: red interna sin puertos publicados, alias
`development-security-database`, TLS desde el arranque, volumen desechable, migraciones
en modo de producción y comprobación del API mediante `docker exec`. LAB-01 pasó en
Docker local con API de producción, PostgreSQL aislado y 75 migraciones; no publicó
puertos y limpió sus recursos etiquetados. El workflow CI ejecuta este gate.
Se añadieron imágenes de laboratorio por corrida sobre las bases productivas ya
construidas: broker, proxy de privacidad y navegador con el entrypoint que acepta el
certificado autofirmado de fixture. El helper copia solo el certificado público y
configuración de prueba, y hace el smoke de SAN/entrypoint en contenedores sin red.
Se puede invocar localmente con `pnpm lab:build-images -- <run-id> <fixture.pem>
<broker-base> <privacy-egress-base> <privacy-browser-base>`. LAB-04 pasa localmente
con artefactos construidos desde este árbol: la primera ejecución falla, el retry
vuelve a solicitar y el informe aparece sin recargar. Captura todos los estados de
aceptar/rechazar antes de elegir, después de elegir y después de recargar; la fixture
muestra 1→0→1 cookies al rechazar y recargar. El aviso tiene enlace a política. El
gate exige FCP, LCP, CLS, TBT, TTFB, bytes y puntuación numérica móvil/escritorio. CI
ejecuta LAB-04 con artefactos del mismo SHA.

El gate encontró dos ejecuciones remotas que completaban el trabajo con inventarios
de privacidad y rendimiento desconocidos, aunque el mismo recorrido pasó localmente.
Se añadió al diagnóstico exclusivo del laboratorio el estado de los tres flujos del
navegador y los contadores agregados de conexiones/bytes del proxy. Ese registro no
incluye URL, contenido ni valores de cookies y permitirá localizar la frontera de
red o navegador que falla en el siguiente intento.

El laboratorio identificó luego que CI devolvía `EAI_AGAIN` al resolver el alias
Docker de la fixture. El runner ahora obtiene de Docker la IP privada de la fixture
en la red interna y la pasa solo a los contenedores de esa corrida. Las conexiones
siguen verificando certificado, SNI y cabecera Host con el hostname sintético; la
comprobación DNS de la auditoría se mantiene separada. Antes del navegador se prueba
HTTPS directo y, si falla, solo se registran fase y código de error. El recorrido
LAB-04 completo pasó localmente con este cambio, incluidos retry, cookie inicial,
aceptación, rechazo, perfiles de rendimiento y publicación del informe.

El siguiente gate remoto llegó a la IP pero agotó el timeout TCP (`ETIMEDOUT`).
El runner ahora espera el evento explícito de readiness de la fixture antes de
probar la ruta y, si falla, registra el estado del contenedor y su evento de
arranque sintético. El siguiente CI mostró que la fixture ni siquiera quedaba
activa: el runner usaba `rg` (no instalado en GitHub Actions) para buscar readiness,
y ejecutaba el contenedor con UID 1000 mientras los archivos TLS temporales
pertenecían al UID del job. Ahora el contenedor usa el UID/GID propietario y `grep`,
y sus errores de arranque informan una etapa y un código allowlisted, sin mensajes,
rutas ni datos TLS. Repetí localmente LAB-04 con las imágenes de producción: el
preflight HTTPS y el recorrido completo pasaron. La confirmación remota sigue
pendiente.

Las correcciones de P2 hacen que el retry reenvíe la solicitud autorizada de la misma
URL, que un fallo tardío de Privacidad conserve inventarios previos, que Rendimiento
retenga métricas parciales y diagnósticos, y que un fallo técnico terminal solo se
muestre para el job que lo produjo. El informe anterior permanece visible si una
actualización nueva falla. Solo el fallo terminal del job completo permite mostrar
el error genérico y reintentar; un criterio incompleto o un hallazgo sigue siendo
resultado de auditoría. El polling consulta por hostname y UUID de job;
la ruta/query se mantiene en memoria en el navegador y el informe se obtiene por
`ds_scan_runs.job_id`. Una prueba HTTP retrasa el POST de una URL, cambia a otra y
comprueba que la respuesta vieja no toma control de la vista. Una respuesta de error
del job nunca sustituye un informe ni un estado de criterios.

No se modificaron umbrales, puntuaciones ni reglas legales. Pasaron localmente
`ci:verify quality`, los 7 E2E, Lighthouse (100 en rendimiento, accesibilidad y
buenas prácticas tanto móvil como escritorio), PostgreSQL (200 pruebas de
persistencia y 1 de worker), `ci:verify audit` y el Quality Gate local de Sonar. Sonar
registra 87 issues históricos cerrados y ninguno abierto. Siguen apareciendo avisos
de rutas de cobertura LCOV sin resolver y falta de blame en archivos aún sin commit;
se revisarán tras subir el commit. La suite Postgres detectó que el nuevo polling
necesita permisos de lectura para `ds_scan_jobs.trigger` y `ds_scan_runs.job_id`; el
provisioning local y de producción ahora concede esas columnas mínimas y la prueba
como rol `ds_api` pasa.

Además, la respuesta pública ya conserva los bytes transferidos por móvil y escritorio
cuando cada perfil supera 1 MB, hasta el límite de 64 MiB que admite la ingesta. Antes,
esa proyección descartaba esas cifras y la interfaz podía ocultar puntuaciones ya
calculadas. La regresión se verificó en la proyección y en el informe de navegador;
no se cambiaron la rúbrica ni las notas.

### Contrato de Rendimiento domain-v5 · 29-11-2026

P3 añade un corpus compartido para la medición completa, parcial e inválida de
`DS-QUAL-02`, consumido por las pruebas de ingesta Core y persistencia PostgreSQL.
Incluye una ruta con query y transferencias mayores de 1 MB; las pruebas comprueban
que la respuesta pública conserve métricas y diagnóstico parcial sin cambiar estado,
puntuación ni rúbrica. La especificación está en
[`domain-v5-performance-contract-parity.md`](../agentic-guidelines/desarrollo-seguro/domain-v5-performance-contract-parity.md).

En el árbol de trabajo pasaron `ci:verify quality` (518 pruebas Core, 162 de
persistencia sin PostgreSQL, 65 de navegador, 133 de API y 608 de worker), los 7 E2E,
`ci:verify postgres` (203 de persistencia y 1 de worker), Lighthouse (100 en
Rendimiento, Accesibilidad y Buenas prácticas en móvil y escritorio), LAB-04 integral
y el Quality Gate de SonarQube local. Sonar notificó 12 rutas LCOV sin resolver,
aviso ya conocido; el análisis terminó con Quality Gate aprobado. `ci:verify audit`
pasó en la ejecución local mostrada por el desarrollador (ambas auditorías indicaron
que no había vulnerabilidades conocidas). El lockfile y los manifiestos de dependencias
no cambiaron al sincronizar la rama con `main`.

## 30 de noviembre de 2026 · Lote P4 de presentadores del portal

Se extrajeron `DomainSearchForm`, `AnalysisRequestPanel` y `AspectProgress` a
módulos separados. El portal conserva normalización, solicitudes, autorización,
decisiones de reintento y orquestación del progreso. La especificación del lote
está en [`portal-interaction-presenters-batch.md`](../agentic-guidelines/desarrollo-seguro/portal-interaction-presenters-batch.md).
Las pruebas directas de los tres componentes y la suite de integración del portal
pasaron 74/74; lint, typecheck, `ci:verify quality`, `ci:verify audit`, PostgreSQL
aislado, LAB-01, LAB-04, Playwright 7/7 y Lighthouse también pasaron. Lighthouse
obtuvo 100 en Rendimiento, Accesibilidad y Buenas prácticas en móvil y escritorio;
SEO 60 es informativo. La prueba PostgreSQL 17→19 pasó con dos filas y cinco roles,
sin alterar el volumen fuente. Trivy 0.76.2 pasó en las ocho imágenes de aplicación
y PostgreSQL 19: cero HIGH/CRITICAL con arreglo disponible. El informe bruto de
PostgreSQL contiene 72 hallazgos sin arreglo (71 HIGH y 1 CRITICAL, 21 CVE). El
SonarQube Community pasó el Quality Gate sobre 402 fuentes TypeScript. Persisten
avisos no bloqueantes: la imagen no contiene metadatos SCM, Node 26 no está entre
las versiones recomendadas por el scanner y la cobertura LCOV puede repetir las
12 rutas no resueltas ya registradas. CI #789 pasó quality, PostgreSQL,
Playwright/Lighthouse, construcción de imágenes, ambos laboratorios y Trivy; el
job de deploy quedó omitido en el PR. No hubo cambios en producción.

## 30 de noviembre de 2026 · Lote P4 de datos de Worker y catálogo

Se separaron el mapeo de fallos allowlisted del processor, la lectura de
evidencias documentales de proveedores de su evaluación jurídica, y el parseo,
canonicalización y checksum del snapshot del catálogo de Persistencia. Los
orquestadores, evaluación, consultas, transacciones y contratos públicos se
mantienen en sus fachadas. El alcance está especificado en
[`p4-backend-data-adapters-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-backend-data-adapters-batch.md).

Las pruebas específicas pasaron: Worker 66/66, evidencia documental 12/12 y
snapshot/store 21/21; también lint y typecheck de Worker y Persistencia. Pasaron
`ci:verify quality` y `ci:verify postgres` (Persistencia 209/209 y Worker 2/2),
`ci:verify audit`, PostgreSQL 17→19 sin alterar el volumen fuente, LAB-01,
LAB-04 y Playwright 7/7. Lighthouse obtuvo 100 en Rendimiento, Accesibilidad y
Buenas prácticas en móvil y escritorio; SEO 60 sigue informativo. Sonar pasó el
Quality Gate y Trivy pasó en las ocho imágenes de aplicación y PostgreSQL: cero
HIGH/CRITICAL con fix; el informe bruto de PostgreSQL mantiene 72 sin fix (71
HIGH y 1 CRITICAL). Sonar conserva los avisos no bloqueantes de 12 rutas LCOV,
Node 26 y metadatos SCM ausentes en el contenedor.

El E2E inicial en un puerto temporal descubrió que la prueba de privacidad
consideraba externo cualquier puerto distinto de 4173. Se cambió a comparar el
origen real de la página y se repitió la suite completa en un puerto aislado:
7/7. No se alteró el comportamiento del producto. El lote se subió en `254fb4e`;
CI #790 pasó los cinco jobs. Deploy quedó omitido conforme a P4 y no hubo cambios
en producción.

## 30 de noviembre de 2026 · Lote P4 de diagnósticos de rendimiento

Se extrajeron tres transformaciones puras en Core, Worker y Web: proyección de
diagnósticos seguros por perfil, resolución de completitud de la observación de
privacidad y resumen/formato de métricas de rendimiento. Las políticas,
mediciones, puntuaciones, estados y presentación del informe se conservaron. La
especificación del lote está en
[`p4-performance-diagnostics-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-performance-diagnostics-batch.md).

Pruebas modulares: Core 130/130, Worker 22/22 y Web 59/59. Pasaron `ci:verify
quality`, `ci:verify postgres` (Persistencia 209/209, Worker 2/2), `ci:verify
audit`, Playwright 7/7, Lighthouse 100/100 en Rendimiento, Accesibilidad y
Buenas prácticas en ambos perfiles, LAB-01, LAB-04, Trivy en las ocho imágenes
de aplicación y PostgreSQL sin hallazgos HIGH/CRITICAL bloqueantes, y el
rehearsal PostgreSQL 17→19. Sonar pasó el Quality Gate sobre 414 archivos
TypeScript; dejó avisos no bloqueantes de 13 rutas LCOV, Node 26 y metadatos Git
ausentes en la copia de análisis. CI #795 pasó los cinco gates obligatorios y
el deploy quedó omitido durante P4.

## 30 de noviembre de 2026 · Lote P4 de políticas API y provisioning

Se aislaron tres responsabilidades: validación de evidencia de redirects `www`
en Core; normalización y autorización de solicitudes públicas en API; y escape
SQL/validación de nombres de base compartidos por los provisioners de
Persistencia. Se conservan las respuestas HTTP, allowlists, orden y plantillas
SQL existentes. La definición está en
[`p4-api-persistence-policies-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-api-persistence-policies-batch.md).

Pruebas específicas: Core 132/132, API 163/163 y Persistencia 276 tests; lint y
typecheck de las tres capas pasaron. También pasaron `ci:verify quality`,
`ci:verify postgres` (Persistencia 209/209, Worker 2/2), `ci:verify audit`,
Playwright 7/7, Lighthouse 100/100 en las categorías bloqueantes en móvil y
escritorio, Sonar Quality Gate (421 fuentes TS), LAB-01, LAB-04, Trivy en las
imágenes finales y PostgreSQL 17→19. CI #796 pasó los cinco gates obligatorios;
deploy quedó omitido durante P4.

## 30 de noviembre de 2026 · Lote P4 de runtime y presentación de informe

Se aislaron la clasificación/redacción de fallos Docker en Worker, la copia y
etiquetas de criterios, y las etiquetas/formateo de evidencias del portal. El
runner conserva la orquestación y el portal conserva estados y presentación.
La spec está en
[`p4-runtime-and-report-copy-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-runtime-and-report-copy-batch.md).

Pasaron Worker (70/70 pruebas directas e integradas), Web (212/212), lint y
typecheck; `ci:verify quality`, PostgreSQL (209/209 + 2/2), auditoría de
dependencias, Playwright 7/7, Lighthouse 100/100 en categorías bloqueantes en
móvil y escritorio, Sonar Quality Gate (427 fuentes TS), LAB-01, LAB-04, Trivy
en imágenes finales y PostgreSQL 17→19. CI #797 pasó los cinco gates obligatorios;
deploy quedó omitido durante P4.

## 30 de noviembre de 2026 · Lote P4 de scope y parsers de adaptadores

Se aislaron tres transformaciones puras: validación del scope `domain-v5` en
Core, parseo de solicitudes del sello en API y conversión del resultado SQL de
admisión en Persistencia. Se conservaron límites, errores, filtrado de campos,
semántica del prefijo Bearer, SQL, transacciones y contratos. La especificación
está en
[`p4-domain-scope-and-adapter-parsers-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-domain-scope-and-adapter-parsers-batch.md).

Pasaron Core 138/138, API 193/193 y Persistencia 293/293 pruebas no PostgreSQL
(204 omitidas por configuración). Pasaron `quality:check`, `ci:verify postgres`
(Persistencia 209/209 y Worker 2/2), `ci:verify audit`, Playwright 7/7,
Lighthouse 100/100 en Rendimiento, Accesibilidad y Buenas prácticas para móvil
y escritorio, Sonar Quality Gate (432 fuentes TypeScript), LAB-01 y LAB-04. Las
ocho imágenes finales y PostgreSQL 19 pasaron Trivy sin avisos HIGH/CRITICAL;
el ensayo PostgreSQL 17→19 preservó el volumen fuente, sus 2 filas y 5 roles.
Los gates locales están cerrados. CI #798 pasó los cinco gates obligatorios y
omitió Deploy conforme a P4.

## 30 de noviembre de 2026 · Lote P4 de estado y progreso

Se extrajeron tres transformaciones: precedencia del estado público en API,
validación del mensaje de progreso de Chromium en Worker y mensajes de estado y
fallo del portal Web. Se conservaron todos los estados, el orden de precedencia,
la expiración estricta, la forma del protocolo, códigos y textos. La
especificación previa está en
[`p4-public-state-and-progress-parsers-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-public-state-and-progress-parsers-batch.md).

Pasaron API 199/199, Worker 726 (2 omitidas) y Web 226/226, con lint y
typecheck por paquete; `ci:verify quality`, PostgreSQL (Persistencia 209/209,
Worker 2/2), `ci:verify audit`, Playwright 7/7, LAB-01 y LAB-04 completo.
Lighthouse móvil 100/100/100 y escritorio 99/100/100 en Rendimiento,
Accesibilidad y Buenas prácticas; SEO 60 informativo y sin solicitudes externas
detectadas. Sonar Quality Gate pasó con 438 fuentes TypeScript. Las nueve
imágenes finales pasaron Trivy sin H/C bloqueantes y PostgreSQL 17→19 preservó el
volumen origen, 2 filas y 5 roles. Los gates locales terminaron; CI se ejecutará
después de subir este lote. Deploy omitido durante P4.

## 30 de noviembre de 2026 · Lote P4 de diagnósticos e input

Se separan las etiquetas de diagnóstico TLS en Core, la política de timeout del
executor en Worker y la adición de HTTPS por defecto al input en Web. Las
pruebas locales de paquete y recorrido integrado preservan fallbacks, límites y
URL resultante. Pasaron Core 605/605, Web 238/238 y Worker 729 (2 omitidas),
`ci:verify quality`, PostgreSQL 209/209 + 2/2, auditoría, Playwright 7/7,
LAB-01/LAB-04 y Lighthouse móvil/escritorio. Sonar Quality Gate pasó con 444
fuentes TypeScript; Trivy no encontró H/C bloqueantes en las nueve imágenes
`amd64`. PostgreSQL 17→19 preservó 2 filas, 5 roles y el volumen fuente. El lote
está pendiente de commit, push y CI; Deploy omitido durante P4.

## 1 de diciembre de 2026 · Lote P4 de políticas de ingesta

Se separaron en Core el contrato de perfiles y cobertura, el saneamiento de
evidencias y la proyección de estado/resumen/limitación. La fachada conserva el
orden exacto de validación y los errores previos; no cambian los perfiles, las
reglas de evaluación, puntuaciones, estados ni payloads. La especificación está
en [`p4-scan-ingestion-policy-batch.md`](../agentic-guidelines/desarrollo-seguro/p4-scan-ingestion-policy-batch.md).

Pasaron Core 178/178 pruebas específicas, Worker 41/41, `ci:verify quality`,
PostgreSQL 209/209 + 2/2, Playwright 7/7 y LAB-04 completo hasta persistir y
mostrar el informe. Lighthouse terminó en 100/100 para Rendimiento, Accesibilidad
y Buenas prácticas en móvil y escritorio (SEO 60 informativo). Una ejecución
intermedia dio 92 móvil; dos ejecuciones consecutivas posteriores dieron 100.
SonarQube Quality Gate pasó con cobertura; Trivy 0.76.2 no encontró H/C
bloqueantes en las nueve imágenes y PostgreSQL 17→19 preservó 2 filas, 5 roles y
el volumen fuente. CI se ejecutará tras un único push cuando quede cerrado este
lote. Deploy omitido durante P4.
