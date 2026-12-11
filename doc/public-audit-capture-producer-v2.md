# Productor de checkpoints de auditoría pública V2

`producePublicAuditCaptureCheckpointV2` valida un snapshot ya obtenido por los
adaptadores de captura, aplica allowlists estrictas y genera el contrato
`PublicAuditCaptureCheckpointResultV2`. La salida comparte identidad y
atribución de navegación, red, DNS, TLS y cabeceras; elimina claves no
permitidas y conserva las secuencias locales de network y DNS.

La cobertura solo queda completa cuando hay evidencia concreta: respuesta del
documento principal para red; señales de cabecera medidas para cabeceras; DNS
con A/AAAA observado y host relacionado con las solicitudes; y evidencia TLS
correlacionada con la conexión HTTPS. Si no se observaron ambas familias DNS,
la fuente queda incompleta y no se representa una resolución parcial como un
hecho resuelto V2. Si faltan otras observaciones, el checkpoint conserva causas
por fuente y queda incompleto. La cuota pasa por el árbitro
compartido antes de asignar el resultado, en chunks de hasta 512 KiB.

Este módulo no abre Chromium, consulta DNS, observa sockets TLS ni arranca el
proxy. Tampoco captura cookies, almacenamiento, cuerpos, formularios,
`sendBeacon` o payloads. Para ofrecer una auditoría real aún debe conectarse a
adaptadores CDP/proxy dentro del runtime aislado y pasar las pruebas LAB
Chromium de TLS verificado normalmente y proxy-only egress.
