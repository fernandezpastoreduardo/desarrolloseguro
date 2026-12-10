# Lector de fuentes públicas registradas v1

## Objetivo y alcance

El worker puede recuperar una fuente pública que ya esté registrada en el catálogo versionado y vinculada al mismo análisis. Este incremento sirve como transporte aislado para las acciones `retrieve_registered_source` de Luna; no invoca ni transmite contenido a ningún modelo y no persiste el contenido recuperado.

## Contrato

- La entrada contiene exclusivamente `sourceRef`, `version`, referencias de fuente del análisis y `AbortSignal`. No acepta URL, hostname, ruta ni texto proporcionado por el modelo o por la petición.
- La referencia debe existir exactamente en las referencias del análisis y en `PUBLIC_AUDIT_SOURCES_V2`. La URL y el destino TLS/DNS proceden únicamente de ese catálogo fijo; el transporte existente fija la resolución a IP pública y limita las redirecciones al mismo host.
- Solo se admite HTML `text/html`. Los documentos PDF y otros tipos producen `unsupported_content_type`, sin intentar descargarlos como texto. Las respuestas HTTP no exitosas producen `unavailable`.
- La respuesta contiene metadatos de la fuente, SHA-256 del HTML recibido y texto visible acotado a 64 KiB. Se excluyen `script`, `style`, `template`, `noscript`, `svg`, `canvas`, `iframe`, `form` y `nav`. El texto se marca como `untrustedText`: puede incluir instrucciones adversariales y nunca se interpreta como instrucción de sistema.
- No se guardan ni registran cuerpo, extracto o contenido de error. Cualquier fallo solo devuelve un código de una enumeración segura.
- La extracción no prueba autenticidad jurídica, vigencia de una norma, licencia ni que el contenido sea completo. La ficha de catálogo sigue siendo la referencia de identidad/versionado.

## Criterios de aceptación

1. Solo se solicita la URL exacta de una referencia incluida en el análisis y el catálogo.
2. Referencias desconocidas, versiones distintas o no vinculadas al análisis no producen solicitudes de red.
3. La recuperación mantiene HTTPS con lookup DNS fijado, límite temporal y de bytes, y redirecciones del mismo host del fetcher existente.
4. HTML permitido produce texto visible acotado, hash y metadatos; contenido activo/oculto indicado no forma parte del extracto.
5. PDF, error HTTP, error DNS/TLS/timeout, redirección externa y exceso de tamaño no exponen cuerpo ni error sin sanear.
6. La prueba de integración con el fetcher inyectado confirma selección de destino, cancelación y salida segura. No se toca el scanner de auditoría privada.

## Fuera de alcance y límites

Este lector no implementa extracción PDF, selección de fragmentos legales, transmisión a Luna, caché, almacenamiento, límites agregados por análisis ni una conclusión jurídica. La evidencia extraída es contenido no confiable y requiere controles de prompt injection antes de cualquier invocación futura.
