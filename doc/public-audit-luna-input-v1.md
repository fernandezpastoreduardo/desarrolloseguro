# Entrada saneada de Luna

La capa que prepare una petición para Luna puede tomar el run público y la
instantánea versionada de fuentes y convertirlos en una proyección allowlisted.
Incluye el dominio y destino final, redirecciones saneadas, fases de
consentimiento, observaciones deterministas, cobertura y metadatos de fuentes
que pertenecen a esa ejecución.

La proyección no incluye evidencia original ni bytes, textos de página, cuerpos,
valores de cookies, almacenamiento, cabeceras, IP, secretos, credenciales,
rutas de custodia ni campos que no acepte el contrato del run. Rechaza una
fuente ausente o con versión distinta. Los textos del registro son datos de
fuente y se vuelven a tratar como no confiables.

El contrato de observación actual aporta códigos y referencias, no el contenido
de la evidencia. La proyección tampoco descarga documentos legales ni permite
que Luna los lea por referencia de manera directa. La recuperación de fuentes,
los extractos saneados y el adaptador de producción se integrarán en incrementos
posteriores, cuando estén definidas sus reglas de captura, licencia y egress.
