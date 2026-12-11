# Composición capture-only en runtime coordinator v1

## Alcance

Conectar el socket capture-only ya implementado con el runtime coordinator y el
bridge Chromium existente, manteniendo el entrypoint genérico como ruta
independiente. Este incremento prepara una ruta aislada para el worker público;
no conecta aún el public worker loop, la cola HTTP, el publisher ni un
despliegue. Ninguna solicitud cambia de ruta por hostname ni usa el runner
legacy.

## Configuración y sockets

- Añadir configuración dedicada para `DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET`,
  `DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID` y `DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID`.
- La ruta debe ser absoluta, distinta del socket genérico y del socket del
  bridge. UID/GID deben ser enteros no negativos y coincidir con la identidad
  creada en LAB. El servidor aplica la política común de socket confiable,
  directorio, propietario, grupo y modo `0660`.
- El coordinator solo inicia capture-only si está configurado el bridge
  Chromium requerido. La ruta genérica continúa operativa si capture-only está
  deshabilitado. Configuración capture-only inválida o parcialmente presente
  falla cerrada durante startup y no deja sockets huérfanos.
- Al apagar, la secuencia es: dejar de aceptar requests capture-only, abortar y
  esperar la sesión activa dentro del límite de cleanup; cerrar el socket del
  bridge y su driver; cerrar el socket genérico. El cierre es idempotente y un
  fallo de inicio revierte solo los servidores ya creados por esta instancia.

## Flujo y correlación con bridge

1. El servidor capture-only valida el request y registra un rendezvous con
   `analysisId`, `requestedHostname`, `requestId` como `genericRequestId`, la
   señal de cancelación y el `deadlineAt` de la solicitud. Lo marca terminal
   antes de devolver `ready`, sin invocar el runtime genérico.
2. `ready` conserva sin cambios `analysisId`, `runId`, `requestId` y
   `requestedHostname`. El callback del worker ejecuta el bridge dos veces en
   serie con esos mismos IDs: primero `reject`, después `accept_withdraw`.
3. El servidor bridge acepta cada rama mediante el rendezvous existente,
   conserva su cuota y reglas de orden actuales y, al cerrar ambas sesiones,
   emite el resultado agregado por `onCaptureResult`.
4. Una composición dedicada retiene una sola espera de resultado por request,
   correlacionada por la tupla completa `(analysisId, runId, requestId,
   requestedHostname)`. Rechaza callback duplicado, tardío o cruzado. El
   resultado agregado resuelve `waitForResult`; solo entonces el servidor
   capture-only ejecuta su `close()` y transmite los hechos validados.
5. Si el worker cancela, desconecta, pierde lease o vence el deadline, la señal
   aborta el rendezvous y el bridge. La sesión se limpia antes de soltar el
   slot. La gracia de cleanup es la existente de 5 s; agotarla falla sin
   resultado publicable.

No se introducen nuevos sockets de red, ports ni conexiones directas a destinos
desde el worker. El coordinador conserva el acceso Docker existente y el
bridge sigue siendo el único iniciador del capturador Chromium aislado. La
solicitud capture-only no puede llamar a `runner.execute`, `ScanJobProcessor`,
`ScanRunInput` ni `evaluateVerdict`.

## Criterios de aceptación TDD

- Unitarias de configuración cubren ausencia total, configuración válida,
  valores incompletos, ruta no absoluta y colisión entre los tres sockets.
- Pruebas de composición verifican orden de startup/cleanup, rollback ante
  fallo de cada listener, cierre idempotente y que un startup capture-only
  fallido no cambia la disponibilidad del socket genérico si la causa es
  bridge opcional ausente; con configuración explícita inválida, startup falla.
- Integración local con sockets Unix reales hace request → `ready` → bridge
  `reject` → bridge `accept_withdraw` → callback agregado → cleanup → resultado
  final, preservando IDs, host solicitado y límites. No usa Chromium real en
  esta suite del coordinator; eso se valida en la suite LAB específica.
- Pruebas adversariales cubren run/request/hostname cruzados, agregado
  duplicado/tardío, cancelación, deadline, cierre durante rama, limpieza
  colgada y llamadas al runner legacy. No se envían bytes de captura bruta ni
  secretos por el socket capture-only.
- Regresión: los tests del socket genérico, bridge existente, entrypoint,
  worker composition, auditoría privada y scheduler pasan sin cambiar sus
  contratos o comportamiento.
- Typecheck, lint, build y suites de contrato/integración local completas
  pasan antes del siguiente incremento. La documentación humana se actualiza
  en `doc/` y cualquier elemento implementado se limpia de `wanna-bes.md`.

## No incluido

No se modifica `worker-entrypoint.ts` ni se conecta el nuevo worker client al
worker loop. No se monta el nuevo socket en Compose de producción, no se
activa una ruta pública ni se hace push/deploy. No se cambia DNS/TLS, la política
SSRF, la API pública, el informe, la persistencia, la auditoría privada ni
certificación.
