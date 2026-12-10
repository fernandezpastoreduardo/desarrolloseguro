# Runtime host-side para sesiones de captura pública v1

## Alcance

Conectar el protocolo de sesión Chromium existente al Worker mediante un
contenedor Docker efímero por análisis. El host prepara la red interna y el
proxy de egress controlado, mantiene stdin/stdout del ejecutor durante sus
turnos y devuelve al llamador snapshots saneados. Este incremento no conecta
la cola, Luna, persistencia, API ni UI; tampoco modifica el runtime one-shot o
la auditoría privada.

## Contrato de ejecución

- Validar antes de crear recursos el UUID del análisis, hostname, binarios,
  socket Docker, red de egress e imágenes inmutables.
- Crear una red Docker `--internal` exclusiva del análisis. Arrancar el proxy
  únicamente en la red de egress configurada, conectarlo después a la red
  interna y esperar su readiness antes de iniciar Chromium.
- Ejecutar el entrypoint duplex endurecido existente; el contenedor Chromium
  no recibe egress directo. Mantener el límite agregado de 16 MiB de salida,
  los límites por frame/turno y el timeout total del transporte.
- El launcher Playwright por defecto conserva el receptor `chromium`; el smoke
  de imagen debe abrir y cerrar contexto y CDP antes de navegar.
- Enviar `start` ligado al `runId` y hostname. Validar estrictamente el
  snapshot `before_consent` antes de exponerlo al callback de decisión del
  host. El callback recibe solo el contrato saneado, nunca originales de red,
  secretos ni datos brutos.
- El callback puede elegir `null` para cerrar sin acción, una única selección
  de rechazo o una selección `accept_all`, cada una ligada al snapshot. El host
  valida/correlaciona cada mensaje y devuelve snapshot posterior solo si el
  ejecutor confirma `applied` con fase coincidente (`rejected` o `accepted`);
  `not_applied` y `uncertain` nunca afirman que una acción se completó.
- Cerrar stdin de forma ordenada después del `close` o del resultado terminal.
  Ante timeout, aborto, framing/protocolo inválido o error, terminar el proceso
  y fallar cerrado.
- En `finally`, eliminar por nombre exacto el contenedor de captura, proxy y
  red interna, aun si el setup falló después de comenzar. Cualquier fallo de
  limpieza impide devolver un resultado publicable.
- Las diagnósticas son categorías allowlist y no incluyen URL completa,
  contenido de página, etiquetas de UI ni salida stderr del contenedor. Los
  fallos de arranque distinguen lanzamiento de Chromium, contexto, página,
  attach CDP y arranque del observador, sin propagar mensajes de excepción.

## Aceptación TDD

1. El parser de resultado rechaza claves extra, versión/request/turno
   incorrectos, estados contradictorios y snapshots incompatibles con la fase.
2. Tests del runtime validan orden de recursos y comandos, una sesión cerrada
   sin acción, rechazo y aceptación correlacionados, destino
   final/redirecciones conservados, y ausencia de selección cuando el callback
   elige cerrar.
3. Setup fallido, readiness fallida, aborto, timeout, protocolo inválido,
   resultado malformado y limpieza fallida producen error y no resultado
   publicable; se intenta eliminar cada recurso cuyo alta pudo comenzar.
   Los fallos del navegador reportan etapa allowlist sin contenido de error.
4. El proceso duplex se abre con argumentos de sesión endurecidos; nunca se
   comparte la red del Worker con Chromium ni se monta el socket Docker dentro
   del contenedor.
   El launcher por defecto inicia y cierra Chromium/CDP en la imagen real.
5. Suite worker, laboratorio de contratos, lint, typecheck, build, cobertura y
   Sonar local pasan en el bloque antes de cerrar este incremento.

## Límites

Este adaptador aún no ejecuta la sesión desde una tarea de cola ni la persiste,
presenta o puntúa. El snapshot `accepted` solo registra la captura posterior al
click; no verifica persistencia ni retirada tras recarga. No demuestra el flujo
completo de producto ni habilita un despliegue de piloto por sí solo. La
captura efímera se limita a 16 MiB por análisis; no se conservan bytes
originales. No se realizan envíos de formularios, altas, pagos ni acciones
destructivas.
