# Hallazgo legal de cookies de seguimiento antes de elegir (motor V2)

> **Dictamen 39, p.2 (vigente).** Los textos publicados de V2 ya no califican la conducta ni indican gravedad sancionadora ni cuantías: citan el artículo 22.2 como requisito y usan «La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.». Donde este documento describe «infracción leve» o multas, queda sustituido.

## Qué detecta

Cuando el navegador observa, antes de que el usuario elija nada en el aviso de cookies, la instalación de una cookie o una clave de almacenamiento de un proveedor de analítica, publicidad, mapas de calor o redes sociales reconocido por el catálogo, el informe muestra un **hallazgo jurídico acreditado** por proveedor.

El hallazgo se llama «Hallazgo jurídico acreditado: cookies de seguimiento antes de elegir» y cita:

- la evidencia: las cookies o claves del proveedor en cada rama de la auditoría donde aparecieron antes de elegir;
- el precepto: artículo 22.2 de la Ley 34/2002 (LSSI);
- la calificación legal: **infracción leve**, artículo 38.4.g de la LSSI;
- la multa legal prevista: hasta 30.000 € según el artículo 39 de la LSSI. Es un máximo legal del tipo de infracción, no una multa impuesta y no se acumula automáticamente con otros hallazgos; la cuantía final depende de los criterios del artículo 40 y no hay resolución;
- la autoridad competente: la Agencia Española de Protección de Datos, según el artículo 43.1. Puede actuar de oficio o por denuncia; la denuncia no es necesaria;
- la severidad del informe (`grave`): es un **criterio interno** que pesa en la nota. No es la calificación legal y el informe no la usa como adjetivo de la infracción;
- la fecha de observación, las condiciones de medición y un descargo: es un hecho medido, no una resolución sancionadora; la calificación definitiva corresponde a la AEPD; el informe no evalúa la finalidad de la cookie ni las exenciones del artículo 22.2 de la LSSI.

Las condiciones de medición son: observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas, sin interactuar con el aviso de cookies. En los hallazgos observados tras rechazar, la frase sobre el aviso se sustituye por lo ocurrido: que el robot seleccionó «Rechazar» (con el nombre de la cookie o clave cuando se acredita su instalación y el informe lo trae) o, en los candidatos, que la observación no determina la finalidad jurídica de la tecnología. Los informes publicados antes se muestran también con estos textos. Si la fecha de observación no puede localizarse en la evidencia citada, el informe lo dice; no usa una fecha por defecto.

## Qué no detecta

- Cookies técnicas o exentas, que no tienen reconocimiento de proveedor de seguimiento.
- Google Tag Manager y Matomo Cloud. El primero es un contenedor de etiquetas que no prueba por sí solo qué finalidad tiene lo que carga; el segundo puede configurarse como medición de audiencia anónima, que podría estar exenta de consentimiento. Mientras no haya revisión jurídica, ante esa duda el informe no los trata como infracción. Sus cookies y claves siguen apareciendo como hechos medidos. Google Analytics, HubSpot, Adobe Analytics y Yandex Metrica sí se tratan como infracción.
- Cookies y claves cuya finalidad no está determinada, aunque su proveedor sí sea de seguimiento. Criterio por finalidad: que un proveedor sea de seguimiento no basta; cada cookie o clave se mira por lo que hace. Para Hotjar son `_hjClosedSurveyInvites`, `_hjDonePolls` y `_hjMinimizedPolls` (estado de encuestas), que no son identificadores de seguimiento y no se declaran exentas: sus filas siguen apareciendo como hechos medidos sin hallazgo. Los identificadores de Hotjar (por ejemplo `_hjSessionUser_*` o `_hjSession_*`) producen hallazgo, y también las comprobaciones técnicas `_hjCookieTest`, `_hjLocalStorageTest`, `_hjSessionStorageTest` y `_hjTLDTest`, porque el dictamen jurídico del 2026-12-18 y su ampliación las consideran almacenamiento no necesario aunque no guarden identificador.
- Proveedores de la semilla sin clasificar. Solo cuentan los proveedores curados.
- Peticiones de red a terceros sin cookie propia antes de elegir. Se publican solo como hecho medido; el desarrollador decidió (2026-12-16) no tratarlas como infracción propia. La excepción es la transmisión de un identificador de la medición sin cookies: si su prueba incluye «almacenado», es un hallazgo acreditado; si solo cumple «repetido», un candidato no acreditado. Ver «Transmisión de un identificador antes de elegir».
- Los cambios a métodos sin cookies (scripts que siguen enviando datos tras rechazar): todavía no se evalúan. Las peticiones a proveedores de rastreo tras rechazar sí aparecen, pero como candidato sin precepto ni multa; ver la sección siguiente. El rastreo con cookies o almacenamiento tras rechazar se evalúa como infracción acreditada; ver la sección anterior.

## Cómo se verifica

Un hallazgo solo aparece si la evidencia lo demuestra y el validador lo recalcula desde las mediciones del navegador. Un hallazgo alterado en el informe no se acepta.

## Hallazgos legales tras rechazar

Cuando la auditoría ha pulsado «rechazar» en el aviso de cookies y el navegador vuelve a leer cookies y almacenamiento, el informe puede mostrar otro incumplimiento legal acreditado por proveedor de analítica, publicidad, mapas de calor o redes sociales reconocido por el catálogo. Hay dos variantes, según lo observado:

- **Siguen presentes tras rechazar** (`tracking_storage_persists_after_reject`): título «Hallazgo jurídico acreditado: almacenamiento de seguimiento sin consentimiento que persiste tras el rechazo». La misma cookie o clave de almacenamiento ya estaba antes de elegir y continúa tras rechazar. Cita las filas medidas tras rechazar y las de antes de elegir.
- **Aparecen tras rechazar** (`tracking_storage_appears_after_reject`): título «Hallazgo jurídico acreditado: instalación de almacenamiento de seguimiento sin consentimiento tras el rechazo». La cookie o clave no se observó antes de elegir y se instala después de rechazar. Cita solo las filas medidas tras rechazar.

Ambas usan el mismo precepto (artículo 22.2 de la LSSI), calificación (infracción leve, artículo 38.4.g), multa máxima legal de 30.000 € (artículo 39.1.c), autoridad (Agencia Española de Protección de Datos, artículo 43.1), descargo y condiciones de medición que el hallazgo de antes de elegir. El texto indica que la cuantía es el máximo legal previsto para este tipo de infracción, no una sanción impuesta, que no se acumula automáticamente con otros hallazgos, y que el bloque requiere que resulte aplicable la legislación española. La mera accesibilidad de una web desde España no resulta suficiente para determinarlo. Solo cuentan las cookies y claves de seguimiento reconocidas; las exenciones que no se descartan (Google Tag Manager y Matomo Cloud) no producen hallazgo. La conducta publicada es «Cookies o almacenamiento de seguimiento presentes tras rechazar el consentimiento».

En el informe, la descripción de cada hallazgo no repite el bloque legal común: ese bloque aparece una sola vez en la sección «Normativa y procedimiento», junto con la fecha de observación del informe, la versión de metodología, las referencias de evidencia de los hallazgos legales y el procedimiento para pedir su revisión o rectificación (enlace a «Si un informe es erróneo» en la metodología). Allí es el único aviso de cuantía: el máximo legal por tipo de infracción, que no se suma ni se acumula automáticamente con otros hallazgos. No se muestra importe por hallazgo. Si las evidencias citadas no tienen fecha de observación, la fecha del bloque es la de finalización de la auditoría y se indica como tal.

Un informe sin lectura tras rechazar no contiene estos hallazgos. Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md). La revisión jurídica de interpretación y redacción de estos textos concluyó el 2026-12-18; la acreditación técnica sigue condicionada por el dictamen.

## Peticiones a proveedores de rastreo tras rechazar (candidato)

Si, tras rechazar, el navegador registra una petición a un host de un proveedor de analítica, publicidad o mapas de calor reconocido por el catálogo, el informe muestra un **candidato** «Peticiones a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento», una entrada por proveedor, con las peticiones que la sostienen.

Es un hallazgo **no acreditado**. El informe lo muestra en «Pendiente de confirmar», con su certeza («Posible») y su fase («Tras rechazar»), y dice que la evidencia no acredita por sí sola almacenamiento o acceso no autorizado y que no se atribuye una infracción legal. No tiene precepto, calificación, multa, autoridad ni consecuencia legal, y no entra en la nota ni en el resumen.

Solo cuentan las peticiones posteriores al clic de rechazo.

Hay que distinguir **petición efectuada** de **intento**. Si el proveedor tiene al menos una petición completada, el candidato es «Peticiones a proveedores…» y cita solo las completadas. Si todas sus peticiones fueron bloqueadas por el propio auditor, fallaron o quedaron pendientes, no hubo transmisión: el candidato es «Intentos de conexión a proveedores…», con un texto que dice que la petición no llegó a completarse y que no se acredita transmisión alguna. Nunca aparecen los dos para el mismo proveedor. Una redirección interna del propio navegador por HSTS (la respuesta 307 que Chromium genera antes de pedir la versión `https` de un sitio que ya la tiene registrada) no es una petición efectuada: no sale a la red y no se cuenta como petición a ningún proveedor; sí cuenta la petición `https` que la sustituye. No hace falta una cookie propia ni inspeccionar parámetros. La sección de estado del navegador muestra, fila a fila, si la petición llevaba un identificador en la URL; ese dato no cambia si el candidato existe. Google Tag Manager y Matomo Cloud no producen candidato, por la misma razón que en la sección anterior.

Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md).

## Peticiones con parámetros potencialmente identificativos tras rechazar (candidato)

Es una variante de la sección anterior. Si, tras rechazar, una petición **efectuada** (completada) a un proveedor de analítica, publicidad o mapas de calor del catálogo incluía un parámetro habitualmente usado para transportar identificadores con valor no vacío, una petición bloqueada o fallida no transmitió ese identificador y no cuenta, el informe muestra un **candidato** «Peticiones con parámetros potencialmente identificativos tras rechazar el consentimiento», una entrada por proveedor.

El criterio para encontrar el parámetro es una lista cerrada de nombres de parámetro de consulta; un parámetro sin valor no cuenta. Los nombres `id`, `vid` y `cd` no se consideran por sí solos: solo cuentan si la misma petición lleva también otro parámetro identificador con valor. El informe solo guarda si lo hubo, nunca la URL, el nombre ni el valor.

Es un hallazgo **no acreditado**, con el mismo tratamiento que el candidato anterior: aparece en «Pendiente de confirmar», con certeza «Posible» y fase «Tras rechazar». Su descripción indica que la presencia de esos parámetros no acredita por sí sola la transmisión de identificadores personales ni una infracción legal. No tiene precepto, calificación, multa, autoridad ni consecuencia legal, y no entra en la nota ni en el resumen. Si un proveedor tiene peticiones con y sin identificador, este candidato cita solo las que lo llevan, y el candidato anterior sigue citando todas.

Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md).

## Transmisión de un identificador antes de elegir

Solo con la medición sin cookies activa (`DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`, **activada en producción desde el 2026-12-18**). Si «almacenado» se completó (la medición está completa, `measured`, o solo le falta «repetido» por presupuesto o fallo) y un proveedor de analítica, publicidad o mapas de calor del catálogo recibe, antes de cualquier elección, un valor del navegador, el informe muestra una entrada por proveedor según la prueba que lo acredita. Cada proveedor aparece como mucho una vez.

### Hallazgo acreditado: prueba «almacenado»

Si la prueba incluye «almacenado» (el valor ya estaba guardado en el navegador antes de la petición de la recarga), el informe muestra un **hallazgo legal acreditado** en la lista de hallazgos, con el título «Hallazgo jurídico acreditado: acceso a identificadores de seguimiento sin consentimiento».

- Cubre la prueba `stored` y `both`. Con `both` el mismo valor cumple «almacenado» y «repetido». Si las dos pruebas recaen en valores distintos, el informe publica solo «almacenado».
- Fundamento: el mismo que la instalación de cookies antes de elegir (LSSI art. 22.2). Se muestra en «Normativa y procedimiento» con la conducta «Acceso a información del equipo terminal y transmisión de un identificador de seguimiento antes de cualquier elección de consentimiento», la calificación, el máximo legal de 30.000 € y la AEPD como autoridad competente. No hay multa por hallazgo y las cuantías no se suman.
- Cuenta en el resumen y en la nota como los demás hallazgos acreditados legales. Cómo afecta a la nota con varios proveedores está pendiente de decisión.

### Candidato: prueba «repetido»

Si la prueba es solo «repetido» (el valor se repite entre cargas y no aparece en un contexto limpio), el informe muestra un **candidato** «Transmisión de un posible identificador de seguimiento sin consentimiento previo», en «Pendiente de confirmar».

- **No es un hallazgo acreditado.** No tiene precepto, calificación, multa ni autoridad, no cuenta en el resumen ni en la nota, y su texto termina diciendo que no se atribuye una infracción legal. La certeza es «Posible».
- La entrada indica la prueba observada: se repite entre cargas y no aparece en un contexto limpio. No se publica ningún valor ni huella.
- Si «repetido» no está completada (presupuesto agotado o fallo), no hay candidato, aunque el informe muestre el proveedor como evidencia. Si «almacenado» sí se completó, el hallazgo acreditado de la sección anterior sigue apareciendo.
- Lo que falta para acreditar otros casos (variante tras rechazar, ampliación de la finalidad no exenta, decisión sobre la nota) está en la especificación `agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md`, sección «Pendiente tras el hallazgo acreditado».

## Transmisión de un identificador tras rechazar

Solo con la medición sin cookies activa (`DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`, **activada en producción desde el 2026-12-18**) y solo si el rechazo del consentimiento se aplicó y quedó verificado. Tras el rechazo, la portada se vuelve a cargar y se comprueba si un valor guardado en el navegador vuelve a salir hacia un proveedor de analítica, publicidad o mapas de calor del catálogo.

- Solo se mide la prueba «almacenado»: el valor ya estaba guardado antes de la recarga posterior al rechazo. No hay prueba «repetido» ni contexto limpio tras rechazar, porque reproducir el estado de rechazo en un contexto limpio no es fiable. Por eso no aparece ningún candidato de esta fase.
- Si la recarga no cabe en 15 segundos, la medición queda como «presupuesto agotado»; si falla, como «fallida». En esos casos no hay hallazgo y el informe no afirma nada sobre el sitio tras rechazar.
- Si se completa, el informe muestra un **hallazgo legal acreditado** en la fase «Tras rechazar», con el título «Hallazgo jurídico acreditado: acceso a identificadores de seguimiento tras rechazar el consentimiento». Su fundamento, cuantía máxima, autoridad y forma de presentarlo son los mismos que el hallazgo de antes de elegir (LSSI art. 22.2), con la conducta «Acceso a información del equipo terminal y transmisión de un identificador de seguimiento tras rechazar el consentimiento». No hay multa por hallazgo y las cuantías no se suman.
- Un proveedor puede aparecer a la vez con este hallazgo acreditado y con el candidato por URL tras rechazar (la petición con un parámetro identificador). Son hechos distintos y se muestran en sus secciones respectivas; cómo se acumulan en la nota está pendiente de decisión.
- Especificación: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md), sección «Variante tras rechazar».

## Estado

Implementado en el núcleo y con pruebas, y conectado a la composición del informe V2 del worker. Solo puede aparecer cuando el informe incluye la observación del navegador antes de elegir. El hallazgo acreditado y el candidato de transmisión de identificador antes de elegir solo aparecen con la medición sin cookies activa, que está activada en producción desde el 2026-12-18. La variante tras rechazar aparece también con esa medición activa y con el rechazo verificado. El candidato nunca es un hallazgo acreditado. Las variantes tras rechazar solo aparecen con la lectura posterior al rechazo activada, que está activada en producción desde 2026-12-18. Aun así, el hallazgo solo aparece si el localizador determinista encuentra un control de rechazo claro (ver [procesador determinista](public-audit-v2-deterministic-processor.md)); si no lo encuentra, el informe no publica fase «tras rechazar».

## Revisión jurídica de la regla de cookies (dictamen 17)

La referencia normativa de este hallazgo (artículos 22.2, 38.4.g, 39.1.c y 43.1 de la LSSI) está contrastada por el abogado (dictamen 17). Para el hallazgo, esto significa:

- La reincidencia no se deduce de que el mismo hallazgo aparezca en varios análisis, de cuántos rastreadores haya ni de cuánto dure el comportamiento. La calificación legal sigue siendo infracción leve.
- La severidad `grave` del informe es un criterio interno de la metodología. No cambia la calificación legal ni los topes de nota.
- El informe no publica nuevas cuantías sancionadoras. La cuantía que muestra hoy es el máximo legal con su descargo; su retirada o mantenimiento está pendiente de decisión del desarrollador.
