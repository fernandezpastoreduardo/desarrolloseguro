# Lote P4: límites de snapshots y ensamblado de declaraciones públicas

## Objetivo

Separar dos responsabilidades puras del Worker en módulos propios, manteniendo
sin cambios la observación de cookies y el resultado del rastreo de documentos
públicos. Las funciones originales quedan como adaptadores/orquestación.

## Alcance e invariantes

1. **Worker · límite de snapshot por fase**: extraer `limitPhaseSnapshot` de
   `privacy-browser-observer.ts` a un módulo de política de snapshots. Conservar
   el truncado de cookies y claves de almacenamiento a
   `MAX_PHASE_SNAPSHOT_NAMES` (50) y marcar cada lectura como completa solo si
   estaba completa y no excedía ese tope. No mutar el objeto de entrada; retener
   `capturedAtMs` y las demás propiedades exactamente.
2. **Worker · ensamblado de declaraciones de política**: extraer las
   responsabilidades puras de `mergeClassification`, `mergeSiteStatements` y
   `mergeLegalContextClaims` de `public-policy-crawler.ts` a un módulo de
   ensamblado. Conservar literalmente las validaciones de identificadores,
   afirmaciones, fragmentos sensibles, topes de cantidad y bytes, procedencia,
   conflicto de origen de datos, orden y textos de error.
   Mover `PublicPolicyClassification` a un contrato neutral propio que puedan
   importar crawler, clasificador y ensamblador; reexportarlo desde el crawler
   para preservar su API TypeScript. El ensamblador no debe depender del tipo
   del orquestador.
3. **Worker · recuperación del coordinador runtime**: al arrancar, distinguir un
   socket Unix activo de un socket huérfano que quedó en el volumen compartido
   después de una terminación abrupta. Solo se puede retirar automáticamente un
   socket cuya ruta esté dentro del directorio privado ya validado, cuyo tipo,
   UID, GID y permisos coincidan con el contrato, cuya conexión de prueba falle
   específicamente con `ECONNREFUSED`, y cuya identidad de archivo (device/inode)
   siga siendo la misma justo antes de `unlink`. No retirar archivos regulares,
   enlaces simbólicos, sockets con propietario/permisos distintos, listeners
   activos ni rutas cuyo sondeo termine por timeout u otro error. La readiness
   del contenedor debe comprobar que se acepta una conexión al socket, no solo
   que existe un inode. Serializar la inspección y retirada mediante un lock
   atómico dentro del directorio privado; si el lock ya existe, fallar cerrado
   sin borrarlo ni tocar el socket. Mantener el fallo cerrado ante condiciones
   no reconocidas. El cliente Worker adjunta diagnósticos permitidos antes de
   que `withScanFailureStage` capture el fallo: socket ausente/no fiable,
   conexión al coordinador y respuesta inválida se distinguen en la persistencia.
   El servidor emite trazas JSON por fase (request aceptada, runner iniciado,
   runner finalizado/error, respuesta enviada), correlacionadas solo por el UUID
   del protocolo; no registra URL, hostname, payload ni texto crudo de errores.
4. Las fachadas conservan el ciclo de navegación, fetch, clasificación, manejo de
   presupuestos, persistencia y resultados pass/fail/unknown. El nuevo módulo no
   decide legalidad, catalogación, consentimiento ni valoración.

## Criterios de aceptación

- Tests directos del limitador: valores por debajo, en y por encima del tope;
  completitud de cada inventario; preservación de la fase/tiempo; no mutación.
- Tests directos del ensamblador: unión/orden de IDs y propósitos; límites y
  rechazo de formas inválidas; procedencia estable; topes globales y por
  proveedor; exclusión de fragmentos sensibles; rechazo por bytes; conflictos de
  origen; acumulación máxima de fuentes. Mantener el contrato de errores actual.
- Import graph sin dependencia del ensamblador hacia el crawler; el tipo público
  existente sigue disponible desde el entrypoint usado por consumidores.
- Las suites existentes `privacy-browser-observer.spec.ts` y
  `public-policy-crawler.spec.ts` verifican la integración sin cambiar evidencias
  ni estados observables.
- Tests del coordinador demuestran que un cierre normal retira el socket; una
  terminación abrupta deja un socket huérfano que se recupera al reiniciar; una
  segunda instancia no borra el socket de un listener activo; y un archivo u
  socket con metadatos no confiables se rechaza intacto. Dos arranques concurrentes
  no pueden retirar un socket bajo recuperación de la otra instancia; un lock
  preexistente se conserva y bloquea solo ese arranque. LAB-04 recrea el
  coordinador, confirma una conexión real de readiness y completa el reintento,
  persistencia y presentación del informe. Los fallos simulados de socket ausente,
  socket no fiable y respuesta inválida llegan a su diagnóstico categórico,
  también a través de `ProcessorAuditorScanExecutor`; las trazas del servidor no
  contienen URL, hostname, payload, mensaje crudo ni secretos.
- El diagnóstico de un callback de progreso conserva la misma categoría tanto
  si el frame está delimitado por newline como si llega como último frame al EOF.
  Una respuesta demasiado grande deja `response_sent` con su categoría real de
  rechazo y nunca como éxito.
- Suite completa Worker, quality/PostgreSQL/audit, un LAB-04 serial y gates de
  build/imágenes/Trivy/Sonar/Lighthouse en el SHA final. No desplegar durante P4.
- Sin dependencias nuevas, cambios de informe o alteraciones legales.
