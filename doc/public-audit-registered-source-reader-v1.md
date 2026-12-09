# Lectura de fuentes públicas registradas

El worker puede recuperar una fuente incluida en el catálogo versionado y vinculada al análisis. Resuelve internamente la URL del catálogo; el llamador solo aporta la referencia y versión registradas. La recuperación usa HTTPS con resolución DNS pública fijada y permite redirecciones limitadas al mismo host.

La versión actual acepta HTML. Devuelve los metadatos de catálogo, un SHA-256 del HTML recibido y texto extraído del documento, marcado en el contrato interno como no confiable. No guarda ni registra el cuerpo. PDF y otros tipos se declaran no compatibles; los errores solo exponen códigos acotados.

La extracción omite elementos activos, navegación y formularios, además de contenido marcado como oculto por atributos o estilos en línea. No ejecuta CSS ni JavaScript, así que no determina por completo la visibilidad resultante en un navegador. El texto sigue pudiendo contener instrucciones adversariales; esta versión no lo envía a Luna ni realiza análisis jurídico. Tampoco acredita por sí sola vigencia normativa, integridad editorial o licencia de reutilización.

La auditoría privada no utiliza este lector.
