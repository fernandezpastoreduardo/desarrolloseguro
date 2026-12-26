# Desarrollo Seguro: alcance actual

Desarrollo Seguro publica páginas de presentación, metodología, privacidad y alcance, información sobre el sello verificable y un portal para consultar informes. El portal permite pegar una dirección web con o sin esquema —si falta, añade HTTPS— o abrirla desde un enlace directo. Consultar una URL nunca inicia un análisis: si no hay informe, el portal lo dice y ofrece solicitarlo; si lo hay, muestra lo guardado. La ruta y la query se conservan y el fragmento se elimina. Para pedir un análisis, el primero o uno nuevo, la persona marca la casilla «Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis.» y pulsa «Solicitar análisis». Mientras se ejecuta el análisis, el portal actualiza el estado sin recargar y muestra por separado el progreso de Legalidad, Privacidad, Seguridad y Rendimiento.

La portada presenta Desarrollo Seguro como una iniciativa abierta de software
ético. Describe el analizador público de webs, los análisis profundos y la
adecuación de software existente, y el desarrollo de webs, ecommerce y
aplicaciones web desde cero. El analizador evalúa aspectos observables de
seguridad, transparencia, privacidad, cumplimiento legal y rendimiento, y
calcula una puntuación de Legalidad propia con su rúbrica. La portada incluye
además secciones que explican por qué este trabajo afecta a personas y
empresas. El formulario de la portada abre `/app/?url=…` con la dirección
escrita y el análisis arranca allí como en un enlace directo.

La navegación de las vistas estáticas mantiene los mismos cinco destinos y el
mismo orden en escritorio y móvil: Inicio, Qué hacemos, Para personas, Para
empresas y Actualidad. Para personas (`/desarrollo-seguro/para-personas.html`)
y Para empresas (`/desarrollo-seguro/para-empresas.html`) son páginas
independientes con contenido propio. El pie repite esos enlaces y ofrece
además el acceso al analizador y la política legal de privacidad.
«Qué hacemos» agrupa la explicación del analizador y los servicios, y da acceso
a la metodología, privacidad, límites e información del sello. `/app/` y
`/app/V2/` comparten con las páginas estáticas la misma cabecera, navegación y
pie: Inicio, Qué hacemos, Para personas, Para empresas, Actualidad, el selector
de tema y el acceso «Analizar una web». El isotipo de la cabecera ocupa toda su altura interior, a sangre del borde izquierdo; en el pie conserva su tamaño reducido. El pie añade la política legal de
privacidad. Todas las páginas, también `/app/`, tienen un selector de tema
claro/oscuro. En la primera visita se sigue la preferencia de color del
sistema; cuando la persona pulsa el selector, la cookie técnica propia
`ds-theme` (un año, ruta `/`) recuerda su elección entre páginas y prevalece
sobre el sistema. El oscuro es la referencia del diseño. Los indicadores de
infracción (sellos, puntos y chips de incumplimiento) conservan el mismo rojo
en ambos temas. El sitio usa solo fuentes del sistema.

La política legal de privacidad no ocupa un enlace de navegación principal. Se puede volver a consultar desde el aviso de primera entrada y el footer.

La portada sigue la dirección visual «escáner vivo». El hero combina el
titular, el formulario de análisis con ejemplos rotativos de dirección y un
escáner animado que muestra un informe de ejemplo con sellos de infracción y
el destino de los datos. Le siguen una cinta de hallazgos de ejemplo, el
bloque «Cinco lentes» con las áreas que observa el análisis (infracciones
legales, consentimiento, seguridad, destino de los datos y rendimiento), los
pasos del análisis, las presentaciones para personas y
empresas, los servicios y una llamada final que incluye la invitación a
participar. Las animaciones se detienen con `prefers-reduced-motion` y el
contenido es visible sin JavaScript. El copy de la portada es provisional
hasta su revisión.

Las vistas «Para personas» y «Para empresas» explican por separado cómo el
software afecta a quienes lo utilizan y qué responsabilidad implica ofrecerlo.
La primera desarrolla los impactos sobre privacidad, seguridad,
accesibilidad, consumo de datos y batería, y tiempo. La segunda presenta los
servicios de análisis, adecuación y desarrollo, además de ejemplos legales
documentados y sus límites. Ambas abren con una cabecera en dos columnas y
una fotografía editorial local (WebP con JPEG de respaldo), y presentan cada
idea en una tarjeta numerada con un pictograma. «Qué hacemos», privacidad y
alcance, la política de privacidad, el sello y la verificación usan la misma
plantilla de contenido; la política añade un índice de secciones que se
mantiene a la vista en escritorio.

Actualidad se encuentra en `/desarrollo-seguro/actualidad.html`. Bajo su H1 «Actualidad, guías e información» presenta el artículo más reciente destacado en horizontal y los otros seis en una rejilla de tarjetas, con fotografías locales optimizadas y pertinentes a cada tema. Cada tarjeta muestra la categoría, el título, el resumen y el botón de lectura, sin fecha ni subtítulo secundario. Cada artículo abre con una portada fotográfica y el titular sobre un velo que mantiene el contraste en ambos temas; sigue la lectura a ancho cómodo, las fuentes y, al lado en escritorio o debajo en móvil, la lista de últimos artículos. El artículo «Seis patrones en las brechas de diciembre» agrupa los casos comunicados en diciembre de 2026 en seis patrones y muestra la fuerza de cada fuente; los patrones son una clasificación editorial, no una causa común, y los casos sin fuente primaria verificada no se incluyen. Los artículos se redactan de forma manual y contrastan las afirmaciones con comunicaciones de las entidades u organismos, textos legales, autoridades oficiales y documentación primaria del estándar citado. En incidentes con investigación abierta, el artículo diferencia datos potencialmente afectados de hechos confirmados. La sección no agrega analítica, cookies de terceros ni solicitudes externas; el sitio usa cookies técnicas propias descritas en la política de privacidad. Un proveedor externo solo recibe una solicitud cuando la persona abre voluntariamente su enlace.

El dossier de incidentes incluye una selección, no un registro exhaustivo: solo publica los casos para los que se localizó una comunicación directa de la entidad u organismo y deja fuera las afirmaciones que no pudo confirmar en una fuente primaria. La edición y actualización de las noticias es manual; la automatización y el panel editorial siguen aplazados.

El analizador público permite consultar cualquier URL válida. Cada informe conserva sus datos, puntuaciones, categorías, estados y clasificaciones; las modales de categoría presentan estados y evidencias técnicas con contraste legible en tema claro y oscuro. La ficha estática de prototipo se retiró porque sus cifras eran históricas y no representaban un informe vigente.

El resumen general cuenta criterios superados, incumplimientos detectados y resultados sin completar; estos grupos cubren los ocho criterios de Legalidad. «Sin resultado» describe una comprobación que el auditor no pudo completar, no un resultado favorable. Legalidad muestra hallazgos jurídicos acreditados aunque otra comprobación técnica quede incompleta. La nota global combina Legalidad y Privacidad al 50 % cuando ambas tienen cobertura suficiente. Si falta Privacidad o no pudo completarse, muestra como provisional la nota disponible de Legalidad y lo identifica dentro del gráfico; si Legalidad tampoco tiene nota, no se inventa una cifra. Un incumplimiento legal acreditado sigue fijando la global en cero. Privacidad muestra su cobertura y no convierte comprobaciones incompletas en una nota favorable. Si la visita inicial completa confirma que no hay cookies ni almacenamiento no técnicos y no existe flujo de consentimiento, el informe explica que no se necesita consentimiento en vez de mostrar «No evaluado». El detalle de Privacidad explica cada criterio y muestra en el mismo modal las capturas de cookies de primera visita, después de aceptar y después de rechazar, incluida la recarga cuando se capturó. Si el auditor no detecta una opción de consentimiento, se indica que esa acción no aplica; si no logra completar una fase, se informa que no hay datos para determinar qué ocurrió. Se muestran cantidades totales, coincidencias del catálogo, muestras acotadas y fuentes oficiales; no se publican valores de cookies. Los informes anteriores conservan sus evidencias originales.

La nota de Rendimiento promedia móvil y escritorio. La tarjeta muestra las métricas disponibles de cada perfil aunque falte su puntuación; en ese caso también indica el diagnóstico y los datos ausentes. La puntuación móvil sigue los pesos y curvas de Lighthouse 13.6.0 sobre métricas medidas por nuestro Chromium; Speed Index se estima con fotogramas acotados y TBT con la ventana de interactividad. Escritorio conserva la rúbrica anterior. No es un resultado oficial de Lighthouse.

La respuesta HTTP inicial y las mediciones de rendimiento del navegador son comprobaciones independientes. Si la primera falla pero los perfiles de móvil y escritorio tienen todas las métricas requeridas, el informe conserva la evaluación de rendimiento y muestra el diagnóstico de la sonda HTTP. Si la respuesta inicial medida supera 2.500 ms, el informe conserva el incumplimiento aunque falten métricas de navegador. En los demás casos con métricas incompletas, el resultado queda como desconocido y se conservan los datos parciales disponibles.

La lectura de cada respuesta HTML pública está limitada a 1 MiB. El recuento `responseBytes` del informe admite ese mismo máximo en la sonda, en la validación y al guardar el informe; los demás contadores conservan sus propios límites. Así, las páginas dentro del presupuesto no se convierten en errores al completar el análisis. El escáner conserva límites globales de solicitudes, bytes y duración, y no guarda el HTML; los informes contienen únicamente evidencia agregada y contadores permitidos.

La tarjeta de Rendimiento muestra también cada nota por separado: Móvil y Ordenador, ambas sobre 100. Mientras se actualizan, mantiene visibles las notas anteriores y añade el estado de carga correspondiente a cada perfil; si una puntuación no está disponible, no la sustituye por cero.

El bloque de inventario backend se titula «Servicios externos utilizados por Grumphya» o «Servicios externos utilizados por Desarrollo Seguro», según el informe. Se omite el resumen que aparecía inmediatamente bajo el título; el inventario, las declaraciones y el detalle comparativo siguen disponibles.

Cada proveedor aparece contraído con su nombre y producto visibles. Cuando hay una comparación pública, sus observaciones, finalidades y fuentes oficiales se integran en el desplegable del proveedor correspondiente. Los servicios que solo aparecen en la comparación también tienen su propio desplegable. El resumen general, la versión del catálogo y los dominios externos sin atribución quedan en «Cómo se revisa la información».

En el informe, la categoría que internamente se llama `ethics` aparece como «Legalidad» en todos los textos. Cada incumplimiento legal acreditado lleva el sello «Observación técnica» y muestra conducta, precepto (artículo 22.2 de la LSSI) y organismo competente, sin tipificación ni cuantías, seguidos de los hechos observados y las fuentes oficiales. Las cuatro tarjetas muestran sus criterios sin un párrafo de resumen redundante. Durante una actualización, cada criterio visible indica si está pendiente o en curso; Rendimiento muestra ese estado por separado para móvil y escritorio.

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

El proxy de privacidad admite hasta 128 túneles TLS simultáneos y contabiliza
cada túnel una sola vez, aunque internamente tenga un socket en cada extremo.
También conserva el límite total de conexiones y de bytes por análisis. Esto
evita que una página con muchas cargas paralelas deje sin conexión recursos
necesarios para mostrar el aviso de consentimiento.

El informe separa cookies acreditadas antes de elegir de las que permanecen tras rechazar y recargar. Para una cookie propia que persiste, la atribución al proveedor puede apoyarse en una solicitud del mismo flujo antes de elegir, siempre que coincidan el nombre y dominio de la cookie en las instantáneas completas; el informe muestra esa fase de corroboración. Las solicitudes que el auditor bloquea se identifican como intentos y no como datos transmitidos. La evaluación legal usa las observaciones de forma independiente de la puntuación de privacidad, para que un fallo de cálculo de la nota no elimine hallazgos acreditados.

En los informes de la Metodología V3, si tras rechazar sigue habiendo cookies o almacenamiento de seguimiento, el análisis repite el rechazo en una segunda carga limpia; el tope de 50 solo se aplica cuando las dos cargas coinciden. «Solo necesarias» y sus variantes cuentan como un rechazo (criterio interno por confirmar). Si en su lugar el aviso ofrece un sustituto («aceptar necesarias», «solo técnicas», «funcionales»), el informe lo dice con el rótulo del botón, lo comprueba en dos cargas y solo resta si consta que pretendía excluir todo lo no necesario y el rastreo continúa; si no consta, ni resta ni aprueba.

Dos restas de Cumplimiento legal relacionadas con el rechazo (ninguna tiene tope global):

- **L4, −25** (desde `public-audit-score-v4`, dictamen 47): el aviso, visible y leído entero en dos cargas concordantes, ofrece «Aceptar» global y en la misma capa no hay un rechazo claro y equivalente (tampoco si solo aparece tras «Configurar»), o un sustituto que consta que excluye todo lo no necesario deja rastreo en dos cargas limpias. Se acumula con L1 y L2 si cada uno tiene su propia evidencia; si L2 ya cuenta el mismo sustituto, L4 falla pero resta 0.
- **L2, −50 con «solo técnicas»** (también con «aceptar necesarias»): solo cuando el aviso explica que esa opción excluye lo no necesario y dos cargas reproducen el rastreo (dictamen 46). Sin esas dos condiciones no resta. «Funcionales» nunca resta en L2.

El detalle de casos está en `agentic-guidelines/desarrollo-seguro/public-audit-v2-single-score.md`, apartado 11.

Cuando Chromium completa una observación concluyente de cookies o solicitudes,
un error independiente de la sonda HTTP inicial no invalida ese resultado ni
impide guardar el informe. Si la observación de Chromium queda incompleta, el
detalle conserva el diagnóstico de transporte y mantiene el control como «sin
resultado» cuando no hay evidencia suficiente.

El proyecto se ejecuta en un stack Docker propio, con base, API, web, redes, secretos y volumen separados. No requiere integrarse en el dominio ni en la infraestructura de otra aplicación. Consulta [Producción](production.md) para su topología.

Cuando un análisis solicitado no puede completar una comprobación, el informe muestra su código `probeErrorCode` junto al control. Si el análisis falla antes de guardar el informe, el estado del análisis y su panel de error muestran los códigos operativos acotados y, cuando el rechazo afecta una comprobación, el identificador de control, su estado y el código de sonda. Estos diagnósticos funcionan para cualquier dominio y perfil registrado; no incluyen mensajes internos, contenido de respuestas ni evidencia sin filtrar.

Para el equipo de operación, los logs internos del worker conservan además el error y stacktrace exactos, asociados al hostname, perfil, job y etapa. Este detalle sirve para diagnosticar fallos de elaboración de informes y no se incluye en el estado público ni en el frontend.

## Hierba y erizo en el borde inferior

Todas las páginas públicas y el portal `/app/` y `/app/v2/` muestran en el borde inferior de la ventana una franja de hierba baja y un erizo en silueta, con el mismo color que la hierba: blanco en el modo oscuro y negro en el claro. La hierba tiene dos capas: la de atrás es translúcida y se mece muy despacio, y la de delante es opaca y quieta. El erizo camina de un lado a otro entre ambas, se detiene de vez en cuando a olfatear y da la vuelta al llegar a un borde. El movimiento empieza un segundo después de cargar la página, para no competir con la carga inicial. La capa es solo decorativa: no se lee como contenido, no recibe clics ni bloquea el desplazamiento, y la página deja espacio al final para que la hierba no tape el texto. En el informe de un análisis la franja no flota: aparece al final de la página, para no tapar nada mientras se lee.

Con la opción «reducir movimiento» del sistema, la hierba no se mece, el erizo no camina y se queda quieto mirando a la izquierda, cerca de tres cuartos de la anchura de la ventana. Si cambia esa preferencia, la capa se actualiza sin recargar la página. La especificación y los criterios de aceptación están en `agentic-guidelines/desarrollo-seguro/meadow-hedgehog.md`.
