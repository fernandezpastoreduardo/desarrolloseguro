# Lote P4: etiquetas TLS, timeout de executor y normalización de input

## Objetivo

Extraer tres funciones puras pequeñas de Core, Worker y Web. Las fachadas
conservan evaluación, ejecución y formulario; los módulos nuevos no cambian
resultados ni límites.

## Alcance e invariantes

1. **Core · texto diagnóstico TLS**: mover `getTlsProbeErrorLabel` de
   `scan-ingestion-policy.ts` a `scan-tls-diagnostic-copy.ts`. Conservar
   literalmente las 15 etiquetas allowlisted y el fallback
   `la prueba no pudo completarse`. No cambiar estados, pass/fail, criterios ni
   evidencia.
2. **Worker · timeout del comando executor**: mover
   `getExecutorCommandTimeoutMs` y las constantes que usa de
   `docker-runtime-coordinator-runner.ts` a `executor-timeout-policy.ts`.
   Conservar literalmente 158000 ms para `domain-v3` y 38000 ms para la rama
   legacy; cualquier otro perfil usa esa rama legacy. No cambiar timeouts,
   invocación ni perfiles.
3. **Web · esquema HTTPS por defecto del input**: mover `addDefaultHttpsScheme`
   de `public-scan-portal.tsx` a `target-url-input.ts`. Copiar literalmente las
   ramas actuales: input vacío/solo whitespace se devuelve intacto; un esquema
   `^[a-z][a-z\d+.-]*://` o `http:`/`https:` se conserva; el resto recibe el
   prefijo `https://`. No recortar, validar ni normalizar otra parte de la URL.

## Criterios de aceptación

- Tests directos cubren todas las etiquetas y fallback, ambos timeouts más el
  fallback de perfil, y los casos de input vacío, whitespace, HTTPS/HTTP,
  esquemas existentes y host/ruta/query sin esquema.
- Las suites de Core, Worker y Web verifican la integración. Se mantienen los
  mismos mensajes, duraciones y URL final; no cambian contratos HTTP, informe,
  legalidad, puntuaciones ni protocolo.
- Sin dependencias nuevas, cambios de despliegue o alteraciones de datos.
- Suites modulares por paquete durante implementación; una vuelta integrada de
  quality, PostgreSQL, audit, navegador/LAB, Lighthouse, Sonar y artefactos para
  el lote. CI final después; sin deploy durante P4.
