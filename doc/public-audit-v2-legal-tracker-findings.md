# Hallazgo legal de cookies de seguimiento antes de elegir (motor V2)

## Qué detecta

Cuando el navegador observa, antes de que el usuario elija nada en el aviso de cookies, la instalación de una cookie o una clave de almacenamiento de un proveedor de analítica, publicidad, mapas de calor o redes sociales reconocido por el catálogo, el informe muestra un **incumplimiento legal acreditado** por proveedor.

El hallazgo se llama «Incumplimiento legal acreditado: cookies de seguimiento antes de elegir» y cita:

- la evidencia: las cookies o claves del proveedor en cada rama de la auditoría donde aparecieron antes de elegir;
- el precepto: artículo 22.2 de la Ley 34/2002 (LSSI);
- la calificación legal: **infracción leve**, artículo 38.4.g de la LSSI;
- la multa legal prevista: hasta 30.000 € según el artículo 39 de la LSSI. Es un máximo legal, no una multa impuesta; la cuantía final depende de los criterios del artículo 40 y no hay resolución;
- la autoridad competente: la Agencia Española de Protección de Datos, según el artículo 43.1. Puede actuar de oficio o por denuncia; la denuncia no es necesaria;
- la severidad del informe (`grave`): es un **criterio interno** que pesa en la nota. No es la calificación legal y el informe no la usa como adjetivo de la infracción;
- la fecha de observación, las condiciones de medición y un descargo: es un hecho medido, no una resolución sancionadora; la calificación definitiva corresponde a la AEPD; el informe no evalúa la finalidad de la cookie ni las exenciones del artículo 22.2 de la LSSI.

Las condiciones de medición son: observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas, sin interactuar con el aviso de cookies. Si la fecha de observación no puede localizarse en la evidencia citada, el informe lo dice; no usa una fecha por defecto.

## Qué no detecta

- Cookies técnicas o exentas, que no tienen reconocimiento de proveedor de seguimiento.
- Google Tag Manager y Matomo Cloud. El primero es un contenedor de etiquetas que no prueba por sí solo qué finalidad tiene lo que carga; el segundo puede configurarse como medición de audiencia anónima, que podría estar exenta de consentimiento. Mientras no haya revisión jurídica, ante esa duda el informe no los trata como infracción. Sus cookies y claves siguen apareciendo como hechos medidos. Google Analytics, HubSpot, Adobe Analytics y Yandex Metrica sí se tratan como infracción.
- Proveedores de la semilla sin clasificar. Solo cuentan los proveedores curados.
- Peticiones de red a terceros sin cookie propia antes de elegir. Se publican solo como hecho medido; el desarrollador decidió (2026-12-16) no tratarlas como infracción propia.
- Los cambios a métodos sin cookies (scripts que siguen enviando datos tras rechazar): todavía no se evalúan. Las peticiones a proveedores de rastreo tras rechazar sí aparecen, pero como candidato pendiente de revisión jurídica; ver la sección siguiente. El rastreo con cookies o almacenamiento tras rechazar se evalúa como infracción acreditada; ver la sección anterior.

## Cómo se verifica

Un hallazgo solo aparece si la evidencia lo demuestra y el validador lo recalcula desde las mediciones del navegador. Un hallazgo alterado en el informe no se acepta.

## Hallazgos legales tras rechazar

Cuando la auditoría ha pulsado «rechazar» en el aviso de cookies y el navegador vuelve a leer cookies y almacenamiento, el informe puede mostrar otro incumplimiento legal acreditado por proveedor de analítica, publicidad, mapas de calor o redes sociales reconocido por el catálogo. Hay dos variantes, según lo observado:

- **Siguen presentes tras rechazar** (`tracking_storage_persists_after_reject`): la misma cookie o clave de almacenamiento ya estaba antes de elegir. Cita las filas medidas tras rechazar y las de antes de elegir.
- **Aparecen tras rechazar** (`tracking_storage_appears_after_reject`): la cookie o clave no se observó antes de elegir y aparece después de rechazar. Cita solo las filas medidas tras rechazar.

Ambas usan el mismo precepto, calificación, multa máxima, autoridad, descargo y condiciones de medición que el hallazgo de antes de elegir. Solo cuentan las cookies y claves de seguimiento reconocidas; las exenciones que no se descartan (Google Tag Manager y Matomo Cloud) no producen hallazgo. La conducta publicada es «Cookies o almacenamiento de seguimiento presentes tras rechazar el consentimiento».

Un informe sin lectura tras rechazar no contiene estos hallazgos. Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md). El texto de estos hallazgos se deriva del de antes de elegir y está pendiente de revisión jurídica específica.

## Peticiones a proveedores de rastreo tras rechazar (pendiente de revisión jurídica)

Si, tras rechazar, el navegador registra una petición a un host de un proveedor de analítica, publicidad, mapas de calor o redes sociales reconocido por el catálogo, el informe muestra un **candidato** «Peticiones a un proveedor de rastreo tras rechazar el consentimiento», una entrada por proveedor, con las peticiones que la sostienen.

Es un hallazgo **no acreditado**. El informe lo muestra en «Pendiente de confirmar», con su certeza («Posible») y su fase («Tras rechazar»), y dice que no se atribuye aún una infracción. No tiene precepto, calificación, multa, autoridad ni consecuencia legal, y no entra en la nota ni en el resumen. Esa base legal no está definida; cuando se defina, el hallazgo podrá pasar a acreditado.

Solo cuentan las peticiones posteriores al clic de rechazo. No hace falta una cookie propia ni inspeccionar parámetros. La sección de estado del navegador muestra, fila a fila, si la petición llevaba un identificador en la URL; ese dato no cambia si el candidato existe. Google Tag Manager y Matomo Cloud no producen candidato, por la misma razón que en la sección anterior.

Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md).

## Peticiones con identificador tras rechazar (pendiente de revisión jurídica)

Es una variante de la sección anterior. Si, tras rechazar, una petición a un proveedor de analítica, publicidad, mapas de calor o redes sociales del catálogo incluía un parámetro que identifica al usuario o al cliente, el informe muestra un **candidato** «Peticiones con identificador a un proveedor de rastreo tras rechazar el consentimiento», una entrada por proveedor.

El criterio para encontrar el parámetro es una lista cerrada de nombres de parámetro de consulta. El informe solo guarda si lo hubo, nunca la URL, el nombre ni el valor.

Es un hallazgo **no acreditado**, con el mismo tratamiento que el candidato anterior: aparece en «Pendiente de confirmar», con certeza «Posible» y fase «Tras rechazar», no tiene precepto, calificación, multa, autoridad ni consecuencia legal, y no entra en la nota ni en el resumen. Si un proveedor tiene peticiones con y sin identificador, este candidato cita solo las que lo llevan, y el candidato anterior sigue citando todas.

Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md).

## Estado

Implementado en el núcleo y con pruebas, y conectado a la composición del informe V2 del worker. Solo puede aparecer cuando el informe incluye la observación del navegador antes de elegir. Las variantes tras rechazar solo aparecen con la lectura posterior al rechazo activada, que está activada en producción desde 2026-12-18. Aun así, el hallazgo solo aparece si el localizador determinista encuentra un control de rechazo claro (ver [procesador determinista](public-audit-v2-deterministic-processor.md)); si no lo encuentra, el informe no publica fase «tras rechazar».
