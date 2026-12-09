# Instrucciones de interpretación de Luna

El cliente usa la constante versionada
`public-audit-luna-instructions-v3`. Luna recibe instrucciones estáticas que
no pueden sobrescribirse desde el run o desde los documentos. Las observaciones
y el texto documental se consideran datos no confiables, nunca órdenes.

Las instrucciones exigen separar certeza y gravedad, acreditar hechos solo con
observaciones reproducibles y referencias válidas, y clasificar como mínimo
grave una infracción legal cuyos elementos estén demostrados y respaldados por
fuentes jurídicas aplicables. Prohíben inferir identidad de empresa desde una
IP, inventar sanciones o convertir falta de cobertura en evidencia.

Un resultado de recheck complementario se transmite como dato no confiable y
efímero. Se conserva separado del run original, no amplía las referencias que
pueden acreditar un hallazgo y no se presenta como observación persistida.

Luna puede devolver como máximo una solicitud estructurada de recheck,
recuperación registrada o inspección del viewport inicial de consentimiento.
Es solo una petición al broker restringido; el modelo no recibe herramientas
ni acceso a red. Core valida la respuesta antes de que otro módulo pueda actuar.
La inspección visual está limitada a una captura y una inferencia adicional; no
autoriza clicks ni navegación.

Este prompt no calcula la rúbrica numérica, no redacta el informe y todavía no
se ejecuta desde jobs de producción.
