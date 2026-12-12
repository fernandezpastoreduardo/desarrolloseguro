# Puente de checkpoint Playwright/CDP V2

## Alcance

Adaptar una ventana CDP ya validada con Chromium al seam
`PublicAuditCaptureBrowserAdapterV2` del opener V2 y proyectarla mediante
`producePublicAuditCaptureCheckpointV2`. Este incremento cubre solo
`before_consent / initial`: abre el observer antes de navegar a la URL canónica
validada, toma una captura después de `domcontentloaded` y combina esa captura
con los hechos DNS de la misma atribución.

No implementa ni simula rechazo, aceptación, retirada, recarga, detección de
consentimiento, selectores, formularios, acciones sobre páginas auditadas,
Worker público, API, persistencia, Luna ni fallback V1. Los otros seis
checkpoints deben fallar cerrados con una clase estable hasta que se apruebe y
defina su driver de estímulos. No se convierte una captura única en una sesión
de siete checkpoints ni se declara completa la cobertura de consentimiento.

## Puerto e identidad

La factory recibe únicamente la Page Playwright que aún no navegó y que queda
bajo su propiedad durante este checkpoint, la identidad canónica, el
`targetUrl` canónico validado, el deadline monotónico, el `now` monotónico
compartido, el ledger `reserve/allocate` compartido y el row-budget de toda la
sesión. No acepta URL de controles, comandos, selectores, headers, scripts,
proxy, contenedores, red, flags, mounts ni datos controlables por página o
Luna.

`createPublicAuditCaptureSessionV2` crea un solo row-budget con el `analysisId`
validado y lo pasa a las dos aperturas de rama. Propaga también el mismo
`reserve`, `allocate` y reloj monotónico; `openDockerPublicAuditCaptureSessionV2`
los entrega al `openBrowser`. Ninguna rama o checkpoint crea presupuestos
paralelos. El opener compara `rowBudget.analysisId` con la identidad y rechaza
una discrepancia antes de crear recursos Docker.
`now()` monotónico gobierna el deadline; `nowDate()` es la fuente UTC usada
exclusivamente para timestamps observados por CDP.

`captureCheckpoint(attribution, context)` admite exactamente
`reject / before_consent / initial`, una sola vez. Comprueba que
`context.reserve` es el mismo `reserve` de sesión y que `rowBudget` pertenece al
`analysisId`. Abre CDP antes de llamar a
`page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout })`, donde
`timeout = min(12 s, deadlineAt - now())`. La señal de aborto cierra la Page
propiedad de este checkpoint para interrumpir una navegación pendiente; el
cleanup espera el resultado terminal de CDP, Page y promesa de navegación.
Tras navegación normal o error de red observable intenta `snapshot()` y deja
que el observer/Producer expresen cobertura incompleta. Si se abortó, expiró el
deadline o falló el cleanup/protocolo, no produce checkpoint. No espera
`networkidle`, que no es determinista ante conexiones persistentes.

Una respuesta HTTP 404/5xx de la navegación solicitada no es excepción de
captura: si Playwright devuelve la respuesta y CDP observa el documento, se
conserva su status en el hecho. El Producer determina la cobertura de transporte;
la severidad de ese status pertenece a una regla posterior, no a este puente.
La URL solo existe en memoria para el GET; no aparece en errores, DTOs o
diagnósticos.

`composeCheckpoint(attribution, observation, dnsFacts)` exige identidad,
atribución y claves exactas coincidentes. Convierte la proyección CDP a la
entrada cerrada del producer y llama a `producePublicAuditCaptureCheckpointV2`
con el mismo ledger. DNS debe venir del `readFacts(attribution)` del opener;
no se sintetiza ni se resuelve de nuevo. La ausencia o cobertura incompleta de
DNS queda incompleta en el checkpoint. La salida es exactamente
`PublicAuditCaptureCheckpointResultV2` ya validado por el producer.

Antes de crear arrays de proyección reserva `2 KiB + 1 KiB` por cada fila
network, TLS, navegación y DNS, en chunks de máximo 512 KiB. La reserva cubre
los wrappers temporales de esta conversión y el mapeo previo del Producer; el
Producer vuelve a reservar la representación del DTO de salida medida por su
contrato. Las claves de todos los niveles CDP se validan antes de proyectar;
una clave extra no se descarta silenciosamente.

El adapter CDP y la Page quedan como propiedad de la factory: `close(signal)`
los cierra una sola vez y espera el cleanup terminal. No cierra el
Browser/Context; el runtime que los crea conserva la responsabilidad de
destruirlos.

## Límites de memoria y privacidad

- Compartir el ledger y row-budget recibidos; no crear presupuesto local.
- Reservar la proyección nueva antes de crear arrays o DTOs, en chunks de hasta
  512 KiB. No clonar campos ya saneados sin necesidad.
- Validar las claves de cada evento antes de leerlas. Rechazar URL, path, query,
  IP, IDs CDP, cookies, bodies, headers arbitrarios, errores y claves extra;
  nunca incluir el valor rechazado en mensajes.
- Solo el Core Producer crea el contrato checkpoint final. No exponer
  `PublicAuditCdpObservationSnapshotV2`, el objeto Playwright, DNS raw,
  `connectionId` o errores de runtime como salida.
- No escribir evidence bruta ni captura en disco, logs, stdout/stderr,
  persistencia o Luna.

## Criterios de aceptación

1. Pruebas de contrato para atribución exacta, llamada única, orden begin →
   navegación → snapshot, URL canónica fija, respuesta 404/5xx, timeout/
   cancelación y cleanup; abortar o expirar después del snapshot pero antes de
   componer tampoco produce checkpoint. El deadline y clock monotónico son
   compartidos con la sesión y `nowDate()` inyecta timestamps UTC.
2. Pruebas del producer con una captura CDP saneada y DNS de la misma
   atribución; identidades cruzadas, claves extra y DNS faltante rechazan o
   devuelven cobertura incompleta según contrato, sin filtrar valores.
3. Prueba LAB real con fixture HTTPS sintético: `captureCheckpoint` produce el
   302→200 observado por CDP y el producer compone un checkpoint V2; el fixture
   no contiene formularios ni acciones de escritura.
4. suites completas Worker y LAB V1; lint, typecheck y `git diff --check`.
   No hacer push ni conectar al Worker productivo en este incremento.
5. Documentar resultado y límite en `doc/`; mantener el adapter CDP
   documentado como seam de captura, no como auditoría de consentimiento.
