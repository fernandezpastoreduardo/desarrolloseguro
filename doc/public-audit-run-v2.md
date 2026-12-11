# Ejecuciones públicas de auditoría v2

`PublicAuditRunV2` conserva los estados, fuentes, observaciones y cobertura del
contrato histórico, y añade las navegaciones saneadas y las mediciones técnicas
deterministas de DNS, TLS, HTTP y cabeceras. Mantiene el perfil de producto
`public-audit-v1`; no transforma una nota ética en certificación ni modifica
los informes V1.

Al validar una ejecución, Core recibe `PublicAuditCaptureDeterministicFactsV2`
como contexto transitorio. Comprueba que sus `runId` y hostname solicitado
coincidan con RunV2, y valida con ese contexto la procedencia de las
mediciones. Los hechos de captura no se copian al Run devuelto por el parser.

Las dos visitas iniciales, una por rama de consentimiento, conservan sus
destinos por separado. El `finalHostname` y `finalScheme` de RunV2 solo tienen
valor si ambas respuestas y destinos están observados y coinciden. Si falta una
respuesta/destino, o si los destinos no coinciden, ambos valores son `null`;
RunV2 debe declararse `incomplete`, marcar cobertura esencial no completa y
registrar la etapa `navigation` con una causa concreta. En ese caso el informe
no debe calcular ni mostrar una cifra. La colección de navegación conserva la
fila basal requerida y representa la respuesta o destino ausente con campos
`null`; no inventa la fila ni elimina el intento.

El campo superior `redirectChain` resume los redirects HTTP basales solo cuando
ambas ramas tienen exactamente los mismos saltos en el mismo orden. Si difieren
queda vacío; `navigationEvents` conserva los saltos y navegaciones completos de
cada intento. Una divergencia de cadenas no vuelve incompleto un Run si el
destino común sí está observado y coincide.

El parser valida un sobre allowlisted y reconstruye su salida, rechazando campos
desconocidos, URLs completas, query/fragmentos, IP, payloads, cookies, valores
de almacenamiento, cabeceras arbitrarias y texto libre de páginas o modelos.
Los datos históricos se siguen leyendo con `parsePublicAuditRunV1`; ese parser
no acepta el discriminador ni los campos de V2.
