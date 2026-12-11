# Worker público `public-audit-v1`

## Alcance del incremento

Este contrato define el bucle aislado que reclama trabajos públicos y coordina
el processor público con la publicación atómica C4. No constituye por sí solo
la composición desplegable ni activa rutas nuevas.

El bucle vive en un módulo propio de `apps/desarrollo-seguro/worker/`. Recibe
puertos inyectados para la cola, processor, almacén de informes, reloj y espera
entre polls. El reloj expone `now()` y la espera acepta la duración restante y
una señal de apagado. No usa `ScanJobProcessor`, stores privados, el scheduler de
certificación ni el rol `ds_worker`.

## Contratos de los puertos

- Cola: `claimNext(leaseDurationMs)`, `renewLease(jobId, leaseToken,
  leaseDurationMs)`, `updateProgress(jobId, leaseToken, progress)` y
  `fail(jobId, leaseToken, errorCode)` mediante el store público dedicado.
- Processor: se crea por claim con un callback `onProgress` síncrono y recibe
  `{ analysisId: jobId, hostname, targetUrl, profileVersion, leaseToken }` y
  una señal de cancelación. El callback serializa las actualizaciones al store
  público y traduce `persistence` a la etapa pública `assembly`; el loop espera
  todas las escrituras antes de elegir un estado terminal. Solo devuelve DTOs
  validados `ready_for_persistence`, `incomplete`, `failed`, `lease_lost` o
  `cancelled`; nunca persiste.
- Informes: `publishUnderLease(jobId, leaseToken, report)` ejecuta el publisher
  atómico C4. Su éxito solo se acepta si el ID devuelto coincide con
  `report.reportId`.

La implementación concreta de `startLease` del processor usa el store público:
renueva periódicamente durante captura e interpretación, y aborta la señal si
la lease se pierde. Las llamadas de renovación también comprueban que la lease
siga vigente en límites de etapa. No se crea una segunda lease ni se deriva el
token para otros componentes.

## Secuencia y estados terminales

1. Reclamar como máximo un trabajo público y mapear su `jobId` a `analysisId`
   sin cambiar hostname, URL admitida, perfil o token.
2. Crear processor con callback por claim y ejecutarlo con señal enlazada al
   apagado. El callback agrega escrituras de progreso en una cadena serial;
   respuesta `false` o rechazo de DB aborta de inmediato. Esperar la cadena
   completa tras `execute` y antes de finalizar. Si alguna escritura falló, no
   publicar ni llamar a `fail` con la vigencia de lease incierta; dejar
   recuperación por expiración.
3. Para `ready_for_persistence` o `incomplete`, publicar solo mediante
   `publishUnderLease`. No llamar a un finalizador aparte. El publisher valida
   dentro de la transacción C4 lease, perfil, hostname, IDs, estado y DTO.
4. Si el processor devuelve `failed` y la lease sigue vigente, mapear la etapa a
   un código cerrado permitido por el contrato de cola y llamar `fail()`; no
   crear fila de informe ni historial. Si `fail()` informa lease inválida, no
   reintentar ni ocultar la pérdida.
5. Si devuelve `lease_lost`, o el apagado cancela un trabajo, no publicar ni
   marcar failed con una lease ya perdida. Esperar cleanup del processor y
   dejar que recuperación de expiradas reprograme el trabajo.
6. Si el publisher falla por conflicto, lease o persistencia, no intentar una
   segunda finalización. Conservar un diagnóstico seguro de etapa/código y
   permitir recuperación por expiración conforme al store.
7. El bucle duerme tras una claim vacía o fallo recuperable. El apagado
   interrumpe el sueño, cierra el trabajo activo y termina sin filtrar token,
   URL completa ni excepción textual.

## Aislamiento

- No se modifica la construcción ni el comportamiento de `createScanWorker`,
  `ScanJobProcessor`, el flujo privado Grumphya, el scheduler o certificación.
- El bucle solo depende de interfaces del perfil público y no puede invocar
  tablas o funciones privadas.
- El processor no recibe un store de informes ni termina la cola; solo el
  bucle posee el límite de persistencia C4.
- Errores internos se convierten en estados/códigos cerrados. No se registra
  lease token, URL, IP, evidencia original, prompt o mensaje arbitrario de
  excepción.

## Criterios de aceptación TDD

1. Una claim pública se traduce exactamente a la claim del processor; la ruta
   completa ejecuta claim → processor → publisher atómico una sola vez.
2. `incomplete` también se publica con el DTO válido y conserva su status; no
   se convierte en `failed` ni recibe cifra si el reporte dice que falta
   observación esencial.
3. Resultado `failed` invoca solo el fallo allowlisted, produce cero informes y
   no llama al publisher.
4. Lease perdida durante cada etapa, progreso o publicación cancela el trabajo;
   no se intenta una terminación alternativa ni se expone el token. Las
   escrituras de progreso concurrentes se serializan y el loop no da un estado
   terminal antes de asentarlas.
5. Apagado mientras espera no reclama trabajo; apagado durante ejecución aborta,
   espera cleanup y no publica un resultado tardío.
6. Falla del publisher no deja un finish separado y el mismo trabajo puede ser
   recuperado por vencimiento. Replay del publisher se delega a la idempotencia
   C4.
7. Pruebas adversariales rechazan job/host/profile/run/report cruzados y
   respuestas store inválidas. Tests de contrato usan el store real contra
   PostgreSQL C4; tests del bucle son ejecutables por separado.
8. Typecheck, lint, build, pruebas del worker, prueba integrada con stores y
   PostgreSQL pasan; la auditoría privada y scheduler se incluyen como
   regresión. Documentación humana terminada en `doc/` y
   `wanna-bes.md` actualizado cuando corresponda.

## Validación de resultados en el límite del loop

El loop vuelve a validar los DTOs como `unknown`; no confía en el tipo TypeScript
del processor ni reenvía sus objetos originales. Reconstruye run e informe con
`parsePublicAuditRunV1` y `parsePublicAuditPublishedReportV1` de Core y comprueba
que coincidan entre sí y con la claim en `runId`, hostname solicitado, perfil,
hostname final, cadena de redirecciones, estado y marcas de tiempo. Campos extra,
incluida evidencia fuera del DTO permitido, se rechazan antes del publisher.
Las pruebas adversariales cubren payloads con claves extra, destinos o estados
cruzados y pruebas aceptadas preservan el informe reconstruido allowlisted.

## Fuera de alcance

Este incremento no registra aún el proceso en `worker-entrypoint.ts` ni en
Docker/producción, no registra el controller HTTP en `DevelopmentSecurityApiModule`,
no compone la captura bridge/Luna real, no incorpora DNS/TLS ausentes, no cambia
el informe/UI, no ejecuta benchmark ni hace el corte del legado. Esos pasos
requieren contratos y recorridos completos propios antes de activar solicitudes
públicas.
