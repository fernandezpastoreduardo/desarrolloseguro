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

La factory recibe únicamente la Page Playwright y adapter CDP de esta
ejecución, la identidad canónica, el `targetUrl` canónico validado, el deadline
monotónico, el ledger `reserve/allocate` compartido y el límite de navegación.
No acepta URL de controles, comandos, selectores, headers, scripts, proxy,
contenedores, red, flags, mounts ni datos controlables por página o Luna.

`captureCheckpoint(attribution, context)` admite exactamente
`reject / before_consent / initial`, una sola vez. Comprueba señal/deadline,
abre CDP antes de llamar `page.goto(targetUrl, { waitUntil: "domcontentloaded" })`
y después llama a `snapshot()`. La URL solo existe en memoria para el GET; no
aparece en errores, DTOs o diagnósticos. No espera `networkidle`, que no es
determinista ante conexiones persistentes. Un error/timeout de navegación,
aborto o fallo de cleanup no produce checkpoint; el caller cierra la Page y
los recursos de runtime.

`composeCheckpoint(attribution, observation, dnsFacts)` exige identidad,
atribución y claves exactas coincidentes. Convierte la proyección CDP a la
entrada cerrada del producer y llama a `producePublicAuditCaptureCheckpointV2`
con el mismo ledger. DNS debe venir del `readFacts(attribution)` del opener;
no se sintetiza ni se resuelve de nuevo. La ausencia o cobertura incompleta de
DNS queda incompleta en el checkpoint. La salida es exactamente
`PublicAuditCaptureCheckpointResultV2` ya validado por el producer.

El adapter CDP queda como propiedad de la factory: `close(signal)` lo cierra
una sola vez y espera el cleanup terminal. No cierra la Page/Browser; el opener
que crea esos recursos conserva la responsabilidad de destruirlos.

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
   navegación → snapshot, URL canónica fija, timeout/cancelación y cleanup.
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
