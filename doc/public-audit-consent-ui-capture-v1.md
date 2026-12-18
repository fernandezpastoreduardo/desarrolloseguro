# Captura efímera de interfaz de consentimiento

El módulo `capturePublicAuditConsentUiV1` obtiene desde una página Chromium ya
abierta un PNG del viewport y una proyección pequeña del árbol de accesibilidad.
Siempre fija la fase `before_consent`; no navega, pulsa controles, ejecuta
JavaScript del modelo, llama a OpenAI, persiste evidencia ni modifica la página.

La captura solicita máscaras negras para `input`, `textarea`, `select`,
`[contenteditable]` e `iframe`, oculta el caret y desactiva animaciones. El PNG
no supera 512 KiB. La proyección permite roles semánticos revisados y estados
booleanos concretos; omite IDs, atributos, URLs, valores de campos y nodos
ignorados, con límites de 256 nodos, 16 KiB de texto y 512 caracteres por
nombre. Si excede una cuota no recorta silenciosamente el artefacto: devuelve
`incomplete` con `capture_budget_exceeded` y omite la imagen. El paso de rechazo
del flujo V2 usa una proyección propia (solo botones y enlaces, hasta 512, sin
imagen); la captura V1 por defecto no cambia. Si el viewport o
el protocolo de accesibilidad no están disponibles, devuelve `failed` con un
código categórico sin el detalle crudo de la excepción.

La captura es contenido público no confiable: puede incluir texto malicioso o
datos personales presentes en la propia página. Las máscaras protegen las cajas
de formulario y los frames visuales; no prueban que todo texto público sea
inocuo ni sustituyen controles de egress. La función aún no está conectada al
broker de Luna ni a jobs de producción, por lo que actualmente no existe envío
de la imagen a un proveedor.
