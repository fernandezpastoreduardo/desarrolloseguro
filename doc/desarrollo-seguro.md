# Desarrollo Seguro: alcance actual

Desarrollo Seguro publica páginas de presentación, metodología, privacidad y alcance, información sobre el sello verificable y un portal para consultar informes. El portal permite pegar una dirección web con o sin esquema —si falta, añade HTTPS— o abrirla desde un enlace directo. Si se consulta una URL sin informe, inicia automáticamente el análisis y muestra el resultado al completarse; al consultar una URL con informe, muestra lo guardado. La ruta y la query se conservan y el fragmento se elimina. Para pedir una revisión nueva de una URL que ya tiene informe, la persona debe confirmar que tiene autorización. Mientras se ejecuta el análisis, el portal actualiza el estado sin recargar y muestra por separado el progreso de Ética, Privacidad, Seguridad y Rendimiento.

La portada explica por qué importa el desarrollo responsable con dos secciones
para públicos distintos. «Te interesa si eres usuario» ordena las consecuencias
para las personas: privacidad y seguimiento, brechas y seguridad, accesibilidad,
consumo de datos y batería, y pérdida de tiempo por errores. «Te interesa si
eres empresa» presenta incumplimientos legales con artículos y sanciones. Para
accesibilidad cita el caso histórico de Vueling: sanción impuesta en 2020 y
confirmada por la Audiencia Nacional en 2024 conforme al artículo 95.3.e del
RDL 1/2013 vigente entonces; el [resumen del Ministerio](https://www.dsca.gob.es/sites/default/files/publicaciones/Boletin-Centro-Europeo-Consumidor-Espana-2-2024.pdf#page=9)
y [AccessibleEU](https://accessible-eu-centre.ec.europa.eu/content-corner/news/vueling-airlines-fined-failing-make-their-website-accessible-2024-04-26_en)
documentan el caso. No lo atribuye a la Ley 11/2023 ni presenta el informe del
sitio como prueba. Los enlaces a fuentes oficiales son voluntarios; la portada
no carga servicios de analítica ni transmite datos a terceros al visitarla.

La navegación principal mantiene los mismos cinco destinos y el mismo orden en la portada, las páginas informativas, Actualidad y el portal `/app/`: Inicio, Actualidad, Metodología, Privacidad y alcance, Sello e informes. El portal conserva además su selector de tema; el sitio público conserva el acceso al buscador.

La política legal de privacidad no ocupa un enlace de navegación principal. Se puede volver a consultar desde el aviso de primera entrada y el footer.

Los heroes de la portada y las páginas informativas se adaptan al ancho de escritorio y móvil. Sus círculos e ilustraciones decorativas se contienen dentro de la maquetación para que no provoquen desplazamiento horizontal ni oculten el texto o las acciones.

Actualidad se encuentra en `/desarrollo-seguro/actualidad.html`. Presenta seis artículos en tarjetas de estilo periodístico y cada tarjeta abre una página con la lectura completa y enlaces a las fuentes. Los artículos se redactan de forma manual y contrastan las afirmaciones con comunicaciones de las entidades u organismos, textos legales, autoridades oficiales y documentación primaria del estándar citado. En incidentes con investigación abierta, el artículo diferencia datos potencialmente afectados de hechos confirmados. La sección no agrega servicios de analítica, cookies ni solicitudes externas al cargar la página; un proveedor externo solo recibe una solicitud cuando la persona abre voluntariamente su enlace.

El dossier de incidentes incluye una selección, no un registro exhaustivo: solo publica los casos para los que se localizó una comunicación directa de la entidad u organismo y deja fuera las afirmaciones que no pudo confirmar en una fuente primaria. La edición y actualización de las noticias es manual; la automatización y el panel editorial siguen aplazados.

La portada muestra `grumphya.com` y `desarrolloseguro.org` como sitios certificados y enlaza con el resultado vigente de cada uno. El buscador permite consultar cualquier URL válida. Cada informe conserva sus datos, puntuaciones, categorías, estados y clasificaciones; las modales de categoría presentan estados y evidencias técnicas con contraste legible en tema claro y oscuro. La ficha estática de prototipo se retiró porque sus cifras eran históricas y no representaban un informe vigente.

El resumen general cuenta criterios superados, incumplimientos detectados y resultados sin completar; estos grupos cubren los ocho criterios de Ética. «Sin resultado» describe una comprobación que el auditor no pudo completar, no un resultado favorable. Legalidad muestra hallazgos jurídicos acreditados aunque otra comprobación técnica quede incompleta. La nota global combina Ética y Privacidad al 50 % cuando ambas tienen cobertura suficiente. Si falta Privacidad o no pudo completarse, muestra como provisional la nota disponible de Ética y lo identifica dentro del gráfico; si Ética tampoco tiene nota, no se inventa una cifra. Un incumplimiento legal acreditado sigue fijando la global en cero. Privacidad muestra su cobertura y no convierte comprobaciones incompletas en una nota favorable. Si la visita inicial completa confirma que no hay cookies ni almacenamiento no técnicos y no existe flujo de consentimiento, el informe explica que no se necesita consentimiento en vez de mostrar «No evaluado». El detalle de Privacidad explica cada criterio y muestra en el mismo modal las capturas de cookies de primera visita, después de aceptar y después de rechazar, incluida la recarga cuando se capturó. Si el auditor no detecta una opción de consentimiento, se indica que esa acción no aplica; si no logra completar una fase, se informa que no hay datos para determinar qué ocurrió. Se muestran cantidades totales, coincidencias del catálogo, muestras acotadas y fuentes oficiales; no se publican valores de cookies. Los informes anteriores conservan sus evidencias originales.

La nota de Rendimiento promedia móvil y escritorio. La tarjeta muestra las métricas disponibles de cada perfil aunque falte su puntuación; en ese caso también indica el diagnóstico y los datos ausentes. La puntuación móvil sigue los pesos y curvas de Lighthouse 13.6.0 sobre métricas medidas por nuestro Chromium; Speed Index se estima con fotogramas acotados y TBT con la ventana de interactividad. Escritorio conserva la rúbrica anterior. No es un resultado oficial de Lighthouse.

La respuesta HTTP inicial y las mediciones de rendimiento del navegador son comprobaciones independientes. Si la primera falla pero los perfiles de móvil y escritorio tienen todas las métricas requeridas, el informe conserva la evaluación de rendimiento y muestra el diagnóstico de la sonda HTTP. Si la respuesta inicial medida supera 2.500 ms, el informe conserva el incumplimiento aunque falten métricas de navegador. En los demás casos con métricas incompletas, el resultado queda como desconocido y se conservan los datos parciales disponibles.

La lectura de cada respuesta HTML pública está limitada a 1 MiB. El recuento `responseBytes` del informe admite ese mismo máximo en la sonda, en la validación y al guardar el informe; los demás contadores conservan sus propios límites. Así, las páginas dentro del presupuesto no se convierten en errores al completar el análisis. El escáner conserva límites globales de solicitudes, bytes y duración, y no guarda el HTML; los informes contienen únicamente evidencia agregada y contadores permitidos.

La tarjeta de Rendimiento muestra también cada nota por separado: Móvil y Ordenador, ambas sobre 100. Mientras se actualizan, mantiene visibles las notas anteriores y añade el estado de carga correspondiente a cada perfil; si una puntuación no está disponible, no la sustituye por cero.

El bloque de inventario backend se titula «Servicios externos utilizados por Grumphya» o «Servicios externos utilizados por Desarrollo Seguro», según el informe. Se omite el resumen que aparecía inmediatamente bajo el título; el inventario, las declaraciones y el detalle comparativo siguen disponibles.

Cada proveedor aparece contraído con su nombre y producto visibles. Cuando hay una comparación pública, sus observaciones, finalidades y fuentes oficiales se integran en el desplegable del proveedor correspondiente. Los servicios que solo aparecen en la comparación también tienen su propio desplegable. El resumen general, la versión del catálogo y los dominios externos sin atribución quedan en «Cómo se revisa la información».

En el informe, la tarjeta de Ética aparece titulada «Legalidad». Las cuatro tarjetas muestran sus criterios sin un párrafo de resumen redundante. Durante una actualización, cada criterio visible indica si está pendiente o en curso; Rendimiento muestra ese estado por separado para móvil y escritorio.

Cuando esos criterios se aprueban, las filas de evidencia muestran «Sin cookies no esenciales instaladas antes de que el usuario las consienta o las rechace.» y «Sin rastreadores conocidos en la página». Si no se aprueban, el informe mantiene etiquetas que no afirman que estén ausentes.

La tarjeta de Seguridad muestra los cuatro criterios, en orden: «El dominio tiene una dirección pública en Internet», «La web protege los datos que envía el usuario», «La web devuelve el contenido de forma segura» y «La web cuenta con protección ante ataques desde el navegador». En el detalle TLS, aceptar TLS 1.0 o 1.1 se presenta como problema porque son versiones antiguas; el texto aclara que es un resultado medido del servidor y no un error de la sonda. La fila de transparencia usa el título «Transparencia con los servicios externos usados por la página».

El portal admite los informes vigentes `domain-v5` del adaptador `domain-v5-network-adapter-2`, incluidos sus bloques de transparencia de políticas, comparación de servicios externos y evaluación ética v6.

El sello verificable enlaza con el informe actual y permite comprobar su estado. Solo acredita el vínculo y vigencia mostrados por la comprobación; el informe describe su alcance concreto y no sustituye una auditoría integral. El footer de las páginas públicas incluye el sello de `desarrolloseguro.org`, que solo se muestra tras verificar el token y una certificación activa con informe vigente; la página de verificación no repite el sello.

La visita pública no usa analítica, cookies no esenciales ni envía datos de visitantes a servicios externos desde el navegador. El inventario de proveedores de infraestructura y los destinos observados durante los análisis se explican por separado en la página de privacidad y alcance.

La comprobación de acceso inicial a la política conserva el resultado observado y, cuando se abre el documento durante el flujo, las instantáneas acotadas de cookies y almacenamiento del navegador antes y después de esa navegación. La persistencia valida el resultado y las instantáneas junto con el informe.

## Auditoría de cookies

En el detalle de Privacidad, los títulos de flujo y de cada etapa de la
auditoría usan texto oscuro sobre las tarjetas menta, también con el tema
oscuro activo, para mantener su lectura clara.

La revisión usa un navegador limpio y registra por separado la visita inicial,
la elección de aceptar o rechazar y la recarga posterior. Así puede mostrar
cookies y peticiones observadas antes y después de la decisión. Tras cargar
la página busca durante un máximo de cinco segundos los avisos que se montan
de forma asíncrona. Los botones
independientes de consentimiento que omiten `type` se pueden pulsar aunque
HTML les asigne por defecto el tipo `submit`. Dentro de un formulario solo se
pulsa un botón con `type="button"`; los controles que podrían enviar o limpiar
el formulario permanecen bloqueados. Cada análisis admite hasta 1.000 solicitudes y conserva
hasta 400 eventos de red por flujo, con un máximo de 64 MiB recibidos y una
respuesta JSON de navegador limitada a 1 MiB. Si el auditor bloquea una
solicitud, el informe la distingue de las comunicaciones que llegaron a recibir
respuesta.

El proxy de privacidad admite hasta 32 túneles TLS simultáneos y contabiliza
cada túnel una sola vez, aunque internamente tenga un socket en cada extremo.
También conserva el límite total de conexiones y de bytes por análisis. Esto
evita que una página con muchas cargas paralelas deje sin conexión recursos
necesarios para mostrar el aviso de consentimiento.

El informe separa cookies acreditadas antes de elegir de las que permanecen tras rechazar y recargar. Para una cookie propia que persiste, la atribución al proveedor puede apoyarse en una solicitud del mismo flujo antes de elegir, siempre que coincidan el nombre y dominio de la cookie en las instantáneas completas; el informe muestra esa fase de corroboración. Las solicitudes que el auditor bloquea se identifican como intentos y no como datos transmitidos. La evaluación legal usa las observaciones de forma independiente de la puntuación de privacidad, para que un fallo de cálculo de la nota no elimine hallazgos acreditados.

Cuando Chromium completa una observación concluyente de cookies o solicitudes,
un error independiente de la sonda HTTP inicial no invalida ese resultado ni
impide guardar el informe. Si la observación de Chromium queda incompleta, el
detalle conserva el diagnóstico de transporte y mantiene el control como «sin
resultado» cuando no hay evidencia suficiente.

El proyecto se ejecuta en un stack Docker propio, con base, API, web, redes, secretos y volumen separados. No requiere integrarse en el dominio ni en la infraestructura de otra aplicación. Consulta [Producción](production.md) para su topología.
