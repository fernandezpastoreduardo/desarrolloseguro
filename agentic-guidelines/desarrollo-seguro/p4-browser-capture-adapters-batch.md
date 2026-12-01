# Lote P4 · adaptadores de captura del navegador

## Objetivo

Reducir las responsabilidades de `worker/src/privacy-browser-observer.ts`
extrayendo la instalación de interceptores de red y la lectura de snapshots del
navegador. `observePrivacyBehavior`, `runFlow` y la secuencia de fases siguen
siendo las fachadas de orquestación.

## Alcance

1. Crear `privacy-browser-request-recorder.ts` para `RequestLedger` y
   `installRequestGate`. El módulo instala las rutas HTTP y WebSocket y actualiza
   los contadores/hosts compartidos. Las decisiones de autorización siguen
   perteneciendo a `PrivacyBrowserRequestGate`.
2. Crear `privacy-browser-state-snapshot.ts` para
   `captureStateSnapshot`, `capturePolicyLinkStateSnapshot`, `captureCookies` y
   `captureStorageKeys`. Reutiliza las proyecciones y el límite de fase actuales;
   no decide completitud de la auditoría ni el estado de un criterio.
3. Crear `privacy-browser-hostname.ts` para extraer `safeHostname`, reutilizado
   por el registro de solicitudes y la captura de frames. Solo acepta URL HTTP o
   HTTPS y conserva `normalizeHostname`; no autoriza destinos ni cambia la
   política de egress.

## Invariantes

- El recorder consulta el mismo gate una vez por cada solicitud HTTP y socket
  WebSocket. Conserva sincronización de `requestCount`, deduplicación por `Set`,
  hosts de señal y de terceros, el callback de bloqueo, `blockedRequestCount`,
  `overflow`, fallback de rutas permitidas, aborto HTTP y cierre de WebSocket.
- Las proyecciones públicas nunca incluyen valores de cookies, almacenamiento,
  `window.name`, cabeceras ni cuerpos.
- Mantener los topes de inventario actuales (200) y de snapshot por fase (50),
  el orden/duplicados y el cálculo de completitud sobre el recuento crudo antes
  de filtrar nombres.
- Los frames sin URL HTTP(S) se omiten sin degradar completitud. Los errores al
  leer cookies, almacenamiento, IndexedDB o Cache Storage conservan el estado
  incompleto actual. No cambia el manejo de errores por fase.
- La captura de la visita a política conserva el tratamiento de dominio de
  cookies, `sameSite`, expiración positiva y orden ya definido.
- La fachada conserva la secuencia inicial/aceptar/rechazar/recargar/enlace de
  política/proveedores, sus contextos aislados, timeouts, presupuesto, estados,
  evidencia y payload. No se toca `runFlow` salvo cambiar imports y llamadas a
  las funciones extraídas.
- Sin cambios a criterios, conclusiones legales, puntuación, endpoints,
  persistencia, permisos de red ni dependencias.

## Criterios de aceptación

- Pruebas directas del recorder con dobles de `BrowserContext` cubren HTTP
  permitido/bloqueado, callback, contadores, orden de hosts, WebSocket, límite y
  `overflow`.
- Pruebas directas de snapshots cubren errores de `context.cookies`, frames
  HTTP(S) y no HTTP, local/session storage, IndexedDB, Cache Storage,
  `window.name`, fallos por fuente, orden, valores excluidos, topes 200/50 y
  completitud antes/después de filtrar.
- Pruebas directas de hostname cubren URL inválida, esquemas no HTTP(S),
  hostname normalizado y URL de frame no confiable.
- Las suites del observer y controles de proveedor fijan equivalencia de la
  fachada. Ejecutar módulos en paralelo y después `ci:verify quality`, PostgreSQL,
  audit, E2E, Lighthouse, LAB-01, LAB-04, Sonar y Trivy sobre el árbol final.
  Resolver primero cualquier carencia del laboratorio local; no usar CI para
  descubrir fallos. Sin deploy durante P4.
