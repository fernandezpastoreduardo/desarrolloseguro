# Lote P4: estado público y parsers de progreso

## Objetivo

Extraer tres funciones puras pequeñas de API, Worker y Web. Cada fachada
conserva su responsabilidad actual y delega la transformación sin cambiar
respuestas, protocolo ni presentación.

## Alcance e invariantes

1. **API · estado público del dominio**: mover `getPublicState` de
   `public-scan.service.ts` a `public-domain-state.ts`. Conservar exactamente
   la precedencia: `optedOut` → `unavailable`; `isUpdating` → `updating`;
   último fallo posterior a `completedAt` del informe, o fallo sin informe →
   `failed`; sin informe ni fallo → `not_scanned`; informe vigente solo cuando
   `expiresAt > now` → `fresh`; igualdad o caducidad → `stale`. No cambiar DTO,
   historial, endpoints ni caché.
2. **Worker · mensaje de progreso de Chromium**: mover
   `isBrowserProgressMessage` de `docker-runtime-coordinator-runner.ts` a
   `browser-progress-message.ts`. Mantener el type guard actual: objeto no-array,
   `protocolVersion === 1`, `requestId` string, `progressEvent` objeto no-array,
   `aspect` convertido con `String(aspect)` a uno de
   `ethics|privacy|security|performance` y `state` en `running|complete`.
   Conservar esa coerción actual (por ejemplo, `aspect: ["privacy"]` pasa); no
   endurecer ni ampliar el protocolo.
3. **Web · textos de estado y fallo**: mover `getEmptyStateMessage` y
   `getScanFailureMessage` de `public-scan-portal.tsx` a `scan-state-copy.ts`.
   Conservar literalmente las cadenas, el `UNAVAILABLE_DOMAIN_MESSAGE`, los
   códigos reconocidos y sus mensajes; `null` o código desconocido conserva el
   fallback. No modificar textos, estados, retry, legalidad ni informe.

## Criterios de aceptación

- Cada módulo tiene pruebas directas de ramas, valores límite y fallback; las
  suites de API, Worker y Web verifican la integración.
- No cambian contratos HTTP, DTOs, protocolos, textos visibles, estado del job,
  evidencia legal, informe ni puntuaciones.
- Sin dependencias nuevas, cambios de despliegue o alteraciones de datos.
- Suites modulares por paquete durante la implementación; una sola vuelta de
  quality, PostgreSQL, audit, navegador/LAB, Lighthouse, Sonar y artefactos para
  el lote. CI final después; sin deploy durante P4.
