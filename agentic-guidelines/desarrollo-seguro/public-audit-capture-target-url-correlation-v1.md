# Correlación de URL y ejecución bridge pública v1

## Alcance

Conectar la solicitud capture-only con las dos sesiones bridge y la navegación
Chromium de `public-audit-v1`. La navegación debe abrir la página introducida,
conservar los identificadores de la solicitud en cada límite y devolver sus
hechos saneados al mismo trabajo. Este cambio no activa la cola/API, no cambia
persistencia ni el motor privado, no inicia una auditoría por hostname y no
modifica la política de red del proxy.

## Contrato de la captura

- El coordinator conserva el `targetUrl` y los UUID `analysisId`, `runId` y
  `requestId` validados en la solicitud capture-only.
- Las ramas `reject` y `accept_withdraw` usan exactamente esos tres UUID y el
  mismo hostname y `targetUrl`. El bridge no genera identificadores aleatorios
  ni permite que cada rama cree una identidad distinta.
- El capturador abre el `targetUrl` solicitado, no una URL nueva derivada solo
  del hostname. La URL debe ser HTTP(S), canónica, sin credenciales y con el
  hostname inicial exacto que consta en la solicitud. Una redirección se sigue
  bajo el proxy existente y conserva una cadena validada desde el dominio
  solicitado hasta el destino final.
- El contrato de `targetUrl` conserva las restricciones vigentes del parser
  capture-only. Esta tarea no decide si la admisión pública debe permitir query
  strings; no puede eliminar ni modificar parámetros silenciosamente.
- El resultado bridge se acepta solo una vez para la tupla completa de
  solicitud. Un ID, hostname o destino cruzado, duplicado o tardío falla sin
  publicar resultado.

## Límites de privacidad y aislamiento

- La URL completa se transmite solo entre procesos locales autorizados para
  realizar la captura. No se incluye en progreso, telemetría, excepciones
  públicas, informes o logs.
- Cookies, contenido de página, payloads, capturas de pantalla y otras
  evidencias brutas no cruzan el protocolo capture-only ni se persisten.
- Las imágenes visuales pueden llegar únicamente al cliente Luna autorizado
  para decidir consentimiento; el resultado de ese análisis es una decisión
  limitada del protocolo, nunca texto libre para la página.
- DNS, validación TLS, autorización de destino, cuotas y limpieza permanecen en
  sus productores actuales. Este cambio no permite a Chromium o Luna abrir
  destinos por fuera del proxy.
- El socket genérico, el runner privado, sus datos, permisos, contratos y
  pruebas no cambian.

## Criterios de aceptación TDD

1. Los parsers del bridge rechazan campos omitidos, extra, UUID nulos o
   repetidos, URLs malformadas, credenciales, hostname discordante y URL
   diferente entre ramas.
2. Pruebas unitarias verifican que `analysisId`, `runId`, `requestId`, hostname
   y URL llegan idénticos desde `capture.open` al socket capture-only, al
   callback `ready`, a ambas ramas bridge, al driver Chromium y al resultado.
3. La integración con sockets Unix reales abre una URL de ruta no raíz,
   ejecuta rechazo y aceptación/retirada en orden, sigue una redirección de
   fixture y recibe el resultado saneado solo después del cleanup.
4. Se prueba cancelación antes y después de `ready`, fallo en cada rama,
   timeout, desconexión, cleanup colgado, callback duplicado y cleanup
   idempotente. Nunca se entrega un resultado parcial como completo.
5. Se usan el mismo límite agregado efímero de 16 MiB y la misma política de
   cleanup de cinco segundos. No se escribe tráfico bruto a disco ni a base de
   datos.
6. La regresión del coordinator genérico, bridge aislado y auditoría privada
   pasa sin alterar sus contratos. Typecheck, lint, build y las suites
   unitarias/contract/integración afectadas pasan localmente.
7. El comportamiento terminado se documenta en `doc/`; no se cambia el
   comportamiento de API hasta completar y verificar su contrato separado.

## Fuera de alcance

No activa `createPublicAuditWorkerLoopV1`, no compone los stores de PostgreSQL,
no instala ni cambia dependencias, no cambia la admisión de URLs, no conecta la
API al worker, no publica informes y no configura Compose o producción.
