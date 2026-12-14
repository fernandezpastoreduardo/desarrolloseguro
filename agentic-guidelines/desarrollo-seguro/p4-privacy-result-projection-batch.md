# P4 · políticas de resultado y proyección de observaciones de privacidad

## Objetivo

Reducir acoplamiento en la captura y ensamblado de evidencias del navegador
separando decisiones puras de resultado y las proyecciones de controles. Se
conserva el recorrido actual de Chromium y el contrato de observaciones.

## Alcance

1. `privacy-observation-result-policy.ts`: extraer la selección del enlace de
   política inicial, la aplicación del resultado de acceso documental y las
   decisiones de resultado/coverage de controles de proveedor que hoy viven en
   `privacy-browser-observer.ts`. No mover navegación, captura ni `catch` por
   fase. `resolvePrivacyObservationStatus` queda fuera: ya pertenece a
   `privacy-observation-status.ts` y no se duplica.
2. `privacy-performance-check-projection.ts`: proyectar las métricas de los
   perfiles móvil/escritorio al check `DS-QUAL-02`, incluida su evidencia,
   estado y resumen.
3. `privacy-check-projection.ts`: proyectar cookies y rastreadores observados a
   `DS-PRIV-05` y `DS-PRIV-06`, manteniendo por separado la cobertura de lectura
   de cookies y de red. `mergePrivacyBrowserChecks` conserva la fachada y
   composición de los proyectores.

## Contratos que se preservan

- La navegación inicial, las fases de aceptar/rechazar, la visita a políticas,
  el reinicio de contexto por proveedor, el request gate y la captura de cookies,
  almacenamiento y red no cambian.
- Un fallo posterior no borra evidencia de fases anteriores. Solicitudes
  bloqueadas por el auditor siguen separadas de solicitudes que recibieron
  respuesta; una captura parcial conserva los datos observados de cada fuente
  cuya cobertura sí se completó.
- Se conservan exactamente estados, resúmenes, limitaciones, severidades,
  puntuaciones, campos/valores de evidencia y reglas de atribución existentes.
  No se añaden conclusiones legales, ni se cambian criterios o payloads.
- La proyección de `DS-QUAL-02` conserva métricas y puntuaciones móvil/escritorio,
  `mobileScoreModelVersion`, máscaras/códigos de diagnóstico, el umbral HTTP de
  2.500 ms y el tratamiento de perfiles incompletos.
- La proyección de cookies y rastreadores conserva las coincidencias con el
  catálogo, el estado `unknown` si falta la cobertura necesaria, y la distinción
  entre intento bloqueado y respuesta observada.
- Las políticas de enlace inicial y controles de proveedor mantienen sus
  estados actuales (`evaluated`, `unknown`, `partial`, `not_applicable`). Si se
  detectó un componente de consentimiento, su enlace prevalece aunque sea
  `null`; si no, se usa enlace informativo antes que footer. `documentAccess` se
  aplica solo al campo correspondiente al enlace seleccionado. La cobertura de
  proveedor da `not_applicable` sin prompt; `unknown` si discovery es unknown;
  `partial` si discovery es parcial, cambia la cantidad de checks o algún check
  no se evaluó; en los demás casos da `complete`. El resultado unknown conserva
  proveedor, interés legítimo declarado, cantidad de toggles, valores nulos y
  listas vacías.
- Para `DS-QUAL-02`, HTTP observado requiere `inspected === true` y tiempo/tamaño
  como enteros seguros. Un tiempo `> 2500 ms` produce `fail` aunque haya perfiles
  incompletos; `pass` exige HTTP observado y ambos perfiles `complete`; los
  demás casos son `unknown`. Métricas nulas se omiten, el código/máscara de
  diagnóstico se conserva y `mobileScoreModelVersion` solo se añade cuando
  existe puntuación numérica móvil.
- Para `DS-PRIV-05`, solo cuenta el inventario `before_choice`; `pass`/`fail`
  requiere lectura completa de cookies, independiente de la lectura de
  almacenamiento. Para `DS-PRIV-06`, solo cuentan solicitudes de terceros
  `before_choice` con tracker confirmado; su existencia da `fail` aunque la
  captura esté incompleta o el auditor las haya bloqueado. Sin coincidencia,
  cobertura de red incompleta da `unknown`; completa da `pass`. Respuestas
  recibidas y bloqueos mantienen sus contadores separados.

## Criterios de aceptación

- Cada módulo extraído tiene pruebas directas de ramas, límites y resultados
  desconocidos; las suites existentes de observer, first-entry access, legal
  cookie findings, assessment builder y coordinator siguen pasando.
- Se conservan las regresiones: el fallo de una fase tardía no borra la inicial;
  los valores secretos no aparecen en la observación serializada; los flujos de
  consentimiento y recarga conservan evidencia; las solicitudes bloqueadas y
  respondidas no se mezclan; los perfiles completos e incompletos se proyectan
  con las mismas claves y estados.
- Las pruebas de módulos comparan checks serializados completos de los tres
  controles. El recorrido integrado afirma `DS-PRIV-05`, `DS-PRIV-06` y
  `DS-QUAL-02` tras sanitización, persistencia y presentación, incluida la
  conservación de snapshots anteriores si falla una fase posterior.
- Se ejecutan las pruebas modulares en paralelo cuando no comparten recursos y
  después el recorrido integrado hasta sanitización, persistencia y presentación,
  más LAB-04, `ci:verify quality`, PostgreSQL, Playwright/Lighthouse, Sonar y
  Trivy en el SHA final. El resultado se contrasta con las salidas existentes.
- No se cambia `scan-ingestion-policy.ts` ni sus criterios. No se añaden
  dependencias ni se despliega durante P4.

## Riesgos

Los datos de cookies, red y rendimiento tienen fuentes de cobertura
independientes. No se debe propagar un estado incompleto de una fuente a las
otras. Las decisiones de resultado del observer son políticas separadas del
detalle operacional de Playwright; no deben absorber lógica de navegación ni
alterar manejo de errores por fase.
