# Sistema visual de páginas públicas

Las páginas estáticas de Desarrollo Seguro comparten fondo marfil, texto carbón,
acento turquesa oscuro y coral para acciones. El logotipo existente conserva su
color y se presenta sobre el fondo claro. La portada sigue la referencia visual
seleccionada: hero fotográfico a sangre, resumen del proyecto con cuatro hitos,
cuatro tarjetas de áreas sobre fondo carbón, banda fotográfica de comunidad y
cierre de participación.

Los títulos usan la familia de sistema `system-ui` para un aspecto sobrio y
legible, sin descargar fuentes. La interfaz usa cuatro tamaños tipográficos,
tres niveles de espaciado y un padding exterior consistente entre secciones.
El contenido de las tarjetas usa la mitad del padding de sección. Las tarjetas
editoriales forman una retícula de hasta cuatro columnas en escritorio; sus
imágenes ocupan el ancho completo. Actualidad usa fotos editoriales locales
para las seis tarjetas de artículo y comparte con la portada la imagen a sangre
y el cuerpo marfil. La retícula se presenta sobre un campo carbón a ancho
completo. Las fotos usan variantes WebP con JPEG de respaldo y un ancho máximo
de 960 px para limitar las descargas en móvil. Las acciones de todas las tarjetas, el
hero y el resto de llamadas a la acción son botones visuales coral con texto
blanco centrado. Conservan semántica de enlace porque llevan a otras secciones
o páginas. El
hover invierte fondo y texto, mantiene un borde coral de 1 px y añade una
sombra suave. Las cards de Actualidad usan el mismo fondo marfil sobre campo
carbón que las cards de áreas de la portada, para conservar el patrón y darles
separación visual.

En las tarjetas de Actualidad, el título aparece primero, seguido de su etiqueta
editorial, el resumen y el botón. Se omiten las fechas y líneas secundarias de
las tarjetas y las páginas de detalle.
En cada detalle, la foto editorial correspondiente abre la página con el título
superpuesto sobre un degradado oscuro. En escritorio, una columna lateral reúne
cinco artículos enlazados con miniatura; en móvil aparece después del artículo.
No se muestra debajo de la portada la categoría editorial ni la línea de autor
y fecha.

La navegación queda sticky y comunica la sección actual con `aria-current` y
un subrayado. En los artículos, Actualidad es la sección actual. Los estados
de foco siguen visibles y las animaciones de entrada se desactivan cuando se
solicita movimiento reducido. Las hojas se mantienen en SCSS, usan recursos
locales y no incorporan dependencias, fuentes remotas ni analítica. El logo usa
un SVG local con solo el isotipo y el nombre a su derecha: «Desarrollo» en el
negro del isotipo y «Seguro» en su turquesa oscuro. El mismo formato aparece en
el encabezado y el pie, en escritorio y móvil. En escritorio los enlaces del
menú se alinean a la derecha; en móvil se ocultan junto con la acción del
encabezado y quedan el logo y el botón de menú. En pantallas muy estrechas
(320 px) el nombre se parte en dos líneas, «Desarrollo» y «Seguro», para que la
cabecera no desborde. El menú móvil ocupa la pantalla,
usa fondo blanco y se cierra con su aspa. Los contenedores principales dejan
12 px de margen interior a cada lado en móvil.

La navegación incluye un selector de tema accesible. Las páginas estáticas
abren en claro sin crear una cookie ni seguir la preferencia del sistema; la
elección explícita de tema se recuerda con una cookie técnica propia. El tema
oscuro actualiza las superficies, textos, navegación, tarjetas, estados y aviso
informativo sin cargar estilos o recursos externos. Los detalles de persistencia
y el copy del aviso están en la [documentación de privacidad](development-security-privacy-policy.md).

La portada usa seis fotografías locales optimizadas y el copy vigente del
analizador ético, los servicios y sus públicos. Conserva la navegación
principal uniforme definida en la documentación de Desarrollo Seguro. Las
imágenes de home y Actualidad se sirven como WebP con el
JPEG original como fallback, sin cambiar sus dimensiones ni sus recortes. El
hero y la noticia principal conservan prioridad de carga; el resto usa carga
diferida. El ancho y alto declarados en HTML corresponden a las dimensiones
reales de cada archivo. El conjunto mantiene una dirección editorial cálida y
natural, con luz suave y tonos neutros, pero cada fotografía representa una
acción y un entorno relacionados con su contenido: biblioteca, jardín
comunitario, transporte público, comercio, infraestructura técnica y decisiones
de privacidad, entre otros. Cambian las personas, el encuadre y el lugar para
evitar que las secciones parezcan variaciones de una misma reunión de oficina.
La conversión WebP actual reduce el peso total un 1,9 % (de 833.374 a 817.778
bytes) frente a los archivos anteriores, manteniendo las dimensiones y la
calidad visual adecuada al tamaño de presentación.

En las páginas de detalle, la imagen de portada también tiene prioridad alta y
las miniaturas del widget de artículos se cargan de forma diferida.

Este sistema se aplica también a las páginas públicas de contenido, Actualidad
y sus artículos, política de privacidad y verificación del sello. No modifica
`/app/`, el motor de análisis ni las vistas de informes de dominios.

Para cambiar sus tokens o anatomía compartida, consulta la especificación de
agente [Renovación visual de las páginas estáticas](../agentic-guidelines/desarrollo-seguro/static-pages-visual-refresh.md).
