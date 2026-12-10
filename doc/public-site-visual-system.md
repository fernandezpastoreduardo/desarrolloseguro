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
completo. Las fotos se sirven con un ancho máximo de 960 px y compresión JPEG
para limitar las descargas en móvil. Las acciones de todas las tarjetas, el
hero y el resto de llamadas a la acción son botones visuales coral con texto
blanco centrado. Conservan semántica de enlace porque llevan a otras secciones
o páginas. El
hover invierte fondo y texto, mantiene un borde coral de 1 px y añade una
sombra suave. Las cards de Actualidad usan el mismo fondo marfil sobre campo
carbón que las cards de áreas de la portada, para conservar el patrón y darles
separación visual.

La navegación queda sticky y comunica la sección actual con `aria-current` y
un subrayado. En los artículos, Actualidad es la sección actual. Los estados
de foco siguen visibles y las animaciones de entrada se desactivan cuando se
solicita movimiento reducido. Las hojas se mantienen en SCSS, usan recursos
locales y no incorporan dependencias, fuentes remotas, cookies ni analítica.

La portada usa seis fotografías locales optimizadas y texto provisional basado
en la lámina; su revisión editorial queda pendiente. Conserva la navegación
principal actual. Este sistema se aplica también a las páginas públicas de contenido,
Actualidad y sus artículos, política de privacidad y verificación del sello.
No modifica `/app/`, el motor de análisis ni las vistas de informes de
dominios.

Para cambiar sus tokens o anatomía compartida, consulta la especificación de
agente [Renovación visual de las páginas estáticas](../agentic-guidelines/desarrollo-seguro/static-pages-visual-refresh.md).
