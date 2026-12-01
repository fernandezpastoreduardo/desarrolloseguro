# Lote P4 · política de fallos y primitivas de limpieza del runtime

## Limpieza aprobada: catálogo de frases no consumido

- Eliminar `worker/src/data/public-policy-language-catalog.ts`: el crawler
  mantiene su propia detección y no lee este archivo independiente.
- Quitar de la especificación vigente la obligación de conservar un catálogo
  local/versionado separado. La detección actual del crawler y los criterios
  públicos de política no deben cambiar.
- Dejar de emitir `policyLanguageCatalogVersion` en análisis nuevos y quitarlo
  como requisito para completar `DS-PRIV-04`. Mantener lectura y validación de
  ese campo para informes históricos persistidos.
- Actualizar la guía de transparencia y las notas de P4 para describir la
  detección que realmente ejecuta el crawler.
- Criterio de aceptación: pruebas focalizadas del crawler, executor y contrato
  de evidencia pasan; no cambian frases detectadas, contadores ni estados
  `pass`/`fail`/`unknown`; los análisis nuevos ya no incluyen la versión sin
  consumidor.

## Alcance

Separar dos responsabilidades actualmente concentradas en
`worker/src/docker-runtime-coordinator-runner.ts`, sin cambiar la auditoría ni
sus resultados:

1. `runtime-failure-policy.ts` contiene el mapeo de errores a códigos públicos
   internos acotados, la selección de etapa diagnóstica, el añadido de
   diagnósticos de frontera y `runRuntimePhase`. El coordinador puede reexportar
   `runRuntimePhase` para mantener sus importadores actuales.
2. `runtime-resource-cleanup.ts` contiene las primitivas `removeContainer`,
   `removeVolume`, `removeNetwork`, `runDockerCleanup`, `waitForChildClose` y
   `isBrokerCleanupComplete`. Recibe la ejecución Docker como función y el
   escritor de diagnósticos; no conoce configuración, nombres ni flags de
   recursos de una sesión.

La fábrica de sesión conserva las banderas de recursos, el guard `closed`, la
secuencia de `close()` y la decisión de cuándo limpiar. Esta separación evita
dividir el estado de vida de una sesión entre el coordinador y el módulo de
primitivas.

## Invariantes de política de fallos

- Mantener exactamente el código `ScanFailureCode` de fallback y los mapeos
  existentes para errores allowlisted, broker, coordinador, volumen, egress,
  respuesta inválida y error genérico.
- `request_aborted` se propaga sin envolver ni sustituir.
- Una excepción conserva `cause`, pero el diagnóstico adjunto no incluye
  mensajes privados, URLs, hostname ni payload.
- Si ya existe un diagnóstico seguro, la frontera lo conserva; si no, usa la
  etapa y el código fallback que correspondan.
- `runRuntimePhase` conserva su firma, etapa y código de fallo observable.

## Invariantes de limpieza

- Mantener `docker rm --force`, `docker volume rm` y la regex que considera una
  ausencia del recurso como limpieza completada. Los errores transitorios se
  reintentan tres veces; cada comando tiene timeout de 3 s y hay 100 ms entre
  intentos.
- Emitir en cada reintento y al agotar intentos el diagnóstico allowlisted con
  intento y `causeCode`. La fábrica conserva el writer protegido que actualiza
  el último diagnóstico y aísla excepciones del sink.
- `waitForChildClose` conserva el éxito inmediato para procesos ya cerrados, la
  espera por evento `close` y el resultado `false` al vencer el timeout.
- `isBrokerCleanupComplete` conserva la regla OR: se considera limpiado si se
  elimina el contenedor o si cierra el proceso; falla solo si ambos resultados
  son `false`.
- Mantener el orden de cierre: executor, navegador de privacidad, proxy,
  network, contenedor broker y espera/cierre forzado del proceso broker, volumen.
- Mantener la regla del broker: basta con que el contenedor se elimine o que el
  proceso cierre; solo fallan ambas cosas a la vez. Para executor, navegador,
  proxy, network y volumen activos, un resultado `false` marca fallo terminal.
  La fachada actual pierde el `false` del borrado de network; este lote lo
  comprobará explícitamente para que no se publique un resultado como correcto
  si no se pudo retirar el recurso aislado.
- La marca `closed` continúa activándose antes de empezar; el fallo no vuelve
  reintentable el cierre. En el arranque, el intento de eliminar un volumen
  conserva el error original aunque la limpieza auxiliar falle.

## Criterios de aceptación

- Pruebas modulares de política cubren cada familia de mapeo, etapas, fallbacks,
  diagnóstico ya adjunto, sanitización y aborto.
- Pruebas modulares de limpieza cubren comandos y opciones exactos, recurso
  ausente, éxito, reintentos y agotamiento con diagnósticos, proceso ya cerrado,
  evento `close`, timeout y la tabla de decisión del broker.
- Pruebas integradas de la fábrica fijan el orden de eliminación y los casos
  límite del broker y de `close()`, incluido el fallo al eliminar network. El
  flujo integrado del runtime confirma que un fallo de ejecución no queda
  oculto por el cierre ni elimina su diagnóstico.
- Ejecutar en paralelo las suites modulares independientes; después ejecutar la
  suite completa del coordinador y el recorrido LAB-04 con artefactos de este
  árbol. Completar los gates locales exigidos por `AGENTS.md` antes de push; CI
  verde después. No hacer deploy durante P4.
- No cambiar aislamiento, permisos de red, tiempos de adquisición, evidencia,
  contratos, persistencia, payload público, criterios legales ni puntuaciones.
