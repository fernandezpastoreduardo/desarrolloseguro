# Captura visual de consentimiento V2

## Alcance

Este módulo captura evidencia visual local para una consulta de consentimiento. No navega, pulsa controles, envía formularios ni decide si el consentimiento es válido. No está conectado al driver de producción.

## Fuente y selección semántica

- La fuente semántica es `Accessibility.getFullAXTree` de la misma sesión CDP y `getByRole` de Playwright en la misma página.
- Antes de pedir el AX tree se reservan 512 KiB del ledger compartido. CDP materializa primero su respuesta; el límite solo acota la inspección/proyección local posterior, no esa asignación transitoria del driver. Un recorrido acotado valida profundidad, elementos, bytes y nombres de campos de la respuesta completa. Después se proyectan únicamente campos allowlistados a nodos de esquema exacto y se limita a 4.096 nodos/512 KiB copiados; IDs duplicados, propiedades `disabled` malformadas, entradas adicionales en el esquema proyectado y valores fuera de límites producen `consent_capture_ax_limit` sin recorrer candidatos ni solicitar imagen. Las reservas no se liberan. El mapa por ID se crea una sola vez. La inspección DOM visual limita descendientes a 2.048 y texto a 4.096 nodos/256 KiB totales, con máximo 2.048 unidades UTF-16 por nodo; excederlo falla cerrado.
- Se acepta exactamente un `dialog` o `alertdialog` visible cuyo nombre accesible identifique cookies, consentimiento, privacidad o preferencias y que contenga un control visible y habilitado de rechazo mapeado sin ambigüedad a DOM.
- Solo si no existe un candidato dialog elegible (semántica, visibilidad, rechazo habilitado y mapeo único) se permite exactamente una `region` visible cuyo nombre accesible identifique explícitamente el tema y contenga ese control. Si hay más de un candidato elegible en el nivel seleccionado, se rechaza.
- Regiones genéricas, nombres ambiguos, candidatos duplicados, controles ambiguos/ocultos y nombres no saneables producen `unavailable`; no se elige por orden.
- La caja debe quedar enteramente dentro del viewport y ocupar como máximo el 60 % del área visible. No se desplaza la página para obtener la captura.

## Presupuesto, imagen y saneamiento

- Se reserva exactamente 512 KiB del presupuesto compartido antes de pedir el screenshot recortado. No se solicita screenshot si la reserva falla.
- Solo se acepta PNG de 8 bytes o más y hasta 512 KiB. Un buffer excesivo, inválido o asociado a fallo se sobrescribe con ceros antes de descartarlo.
- El screenshot enmascara controles/campos, formularios, contenido editable, iframes, canvas, multimedia y regiones dinámicas (`aria-live`, `status`, `alert`). Texto con patrones deterministas de PII, URL/dominio, IP, token, fecha/hora o números largos se enmascara mediante marcas locales efímeras, retiradas al terminar.
- Antes de fotografiar se exige fondo sólido opaco, sin imágenes CSS ni contenido pseudo-elemento, radio/clip/máscara, y sin `opacity`, `filter` o `backdrop-filter` compositivo en el contenedor o sus ancestros. Así el recorte no muestra píxeles de la página subyacente por transparencia o esquinas recortadas. Si no se puede demostrar, se conserva el prompt saneado sin imagen y se marca la cobertura incompleta.
- La clasificación es deliberadamente conservadora: si no puede verificarse el candidato, la caja, el PNG o la reserva, no se adjunta imagen. Los patrones no garantizan detectar toda PII posible; es un filtro acotado, no anonimización universal. Playwright puede materializar el PNG antes de conocer su tamaño final; el límite evita conservar/devolver una imagen sobredimensionada, no evita esa asignación transitoria.
- Los nombres y roles solo se proyectan mediante el builder acotado existente. Selectores, URLs, atributos, valores y nodos AX crudos no salen del resolver local. No se registran errores de navegador ni contenido original.

## Resultado y aceptación

- `ready` contiene un prompt con `imageAvailable:true`, una única imagen y un resolver de control local.
- Si la proyección saneada está disponible pero reserva o captura falla, se devuelve `unavailable` con prompt `imageAvailable:false`, causa estable y resolver local. El host conserva la proyección para diagnóstico, no invoca Luna ni ejecuta acción y marca consentimiento incompleto.
- Si no hay proyección segura, se devuelve `unavailable` con causa y sin prompt; el caller marca la fuente incompleta sin invocar Luna.
- Nunca se informa `imageAvailable:true` antes de validar prompt e imagen.
- Pruebas mínimas: selección única, región solo con nombre explícito, rechazo de candidato genérico/duplicado, caja viewport/área, reserva previa, masking, fallo de máscara/captura, buffer excesivo borrado y prompt sin imagen en salida no disponible.
