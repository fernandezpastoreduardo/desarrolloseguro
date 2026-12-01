# Lote P4 · fronteras del crawler de documentos públicos

## Objetivo

Reducir responsabilidades locales de `public-policy-crawler.ts` separando dos
fronteras comprobables: validación estructural de enlaces descubiertos y captura
de recibos de documentos explícitos. El crawler mantiene la orquestación y su
contrato público.

## Alcance

1. Extraer la validación estricta de enlaces y la comprobación de caracteres de
   ruta a un módulo de política pura, con pruebas directas de entradas válidas,
   enlaces mal formados y objetos con propiedades/prototipos no admitidos.
2. Separar el contrato compartido de solicitud/fetch del crawler y extraer la
   solicitud con timeout de un documento explícito y la clasificación de su
   recibo a un módulo de captura. Añadir pruebas directas de método, hostname,
   path, señal, timeout, rechazo y respuesta aceptada.
3. Mantener el crawler como ensamblador del flujo y conservar las suites de
   integración existentes.

## Límites e invariantes

- No se cambia qué enlaces se aceptan, qué solicitudes se realizan, su orden,
  límites de tiempo/páginas/bytes, DNS/egress, hash, evidencia, diagnósticos ni
  conclusiones.
- No se cambian declaraciones, interpretación legal, catálogo, criterios ni
  puntuaciones.
- Ningún HTML, URL o cuerpo nuevo se añade a la evidencia persistida o a logs.
- Los módulos nuevos no importan el crawler ni crean una dependencia circular.
- Las interfaces públicas existentes siguen siendo compatibles.

## Aceptación y comprobación

- Pruebas independientes para cada módulo extraído.
- Suite completa de `public-policy-crawler` y suites relacionadas del Worker.
- Typecheck y lint del Worker.
- `pnpm ci:verify quality`, PostgreSQL, E2E/LAB-01/LAB-04, Lighthouse,
  cobertura, SonarQube local y auditoría de dependencias antes del push.
- CI de PR completamente verde; no merge ni deploy durante P4.

## Resultado de implementación

- Se crearon `public-policy-discovered-link-policy.ts`,
  `public-policy-document-fetch-contract.ts` y
  `public-policy-explicit-document-fetcher.ts`; el crawler conserva
  reexportaciones de compatibilidad y su orden de orquestación.
- Las pruebas focalizadas del crawler y módulos nuevos pasaron 57/57. El Worker
  completo pasó 957 pruebas, con 2 omitidas por estar marcadas explícitamente;
  typecheck, lint y `pnpm ci:verify quality` pasaron.
- PostgreSQL pasó 210/210 para Persistencia y 2/2 para Worker. LAB-01, LAB-04,
  E2E 7/7, Lighthouse, coverage, SonarQube Quality Gate, Trivy y la prueba de
  upgrade PostgreSQL 17→19 pasaron en local.
- Push y CI del PR están pendientes. No se hará merge ni deploy durante P4.
