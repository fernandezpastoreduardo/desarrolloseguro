# Interceptor de red del capturador público

El interceptor CDP v1 observa la navegación de Chromium ya iniciada por un
capturador público. Coordina el control de requests, una cronología saneada y la
lectura acotada de determinadas respuestas HTTP. No inicia Chromium, no decide
qué botones pulsar y no está conectado todavía a la cola/API de análisis ni al
informe público.

## Qué observa

- Método, hostname normalizado, tipo de recurso, algunos metadatos de cabeceras,
  fase de consentimiento, código y tipo de contenido de respuestas, redirects y
  si una request falló o fue bloqueada.
- Bodies de respuesta que un llamador marque como relevantes. Se inspeccionan
  en memoria y se reenvían al navegador por bloques; el snapshot no incluye sus
  bytes, URLs completas, valores de cabeceras ni cuerpos de solicitudes.
- Los errores de transporte que CDP entrega en la fase de respuesta se anotan
  como request fallida con una causa genérica. La razón original de CDP no se
  publica.

Una respuesta incompleta o un error de protocolo se informa con etapa y código
seguro. Si el arranque CDP falla parcialmente, el interceptor intenta apagar
ambos dominios y retira sus listeners antes de devolver el error de arranque.

## Límites operativos

El contexto Chromium debe ejecutarse dentro del runtime aislado y usar su broker
de egress; este adaptador no configura proxy ni proporciona por sí mismo una
garantía contra SSRF. En esta versión no autoriza POST, no lee valores de
formularios, no captura frames WebSocket y no maneja el consentimiento. La
retención de originales sigue desactivada: los bytes inspeccionados son
efímeros y se descartan al cerrar el capturador.

Los tests de integración usan una fixture HTTPS local. Su gate de prueba solo
autoriza GET a su hostname, puerto efímero y ruta exacta; una petición a otro
host queda bloqueada. Para permitir listeners de loopback, la suite del worker
se ejecuta en el laboratorio local con los permisos requeridos por el entorno.

## Verificación

La implementación se valida con `pnpm --filter @desarrolloseguro/worker test`,
`typecheck` y `lint`. Esta verificación no equivale a un recorrido de producción:
el adaptador aún no está conectado al worker de análisis público, a persistencia,
API ni presentación.
