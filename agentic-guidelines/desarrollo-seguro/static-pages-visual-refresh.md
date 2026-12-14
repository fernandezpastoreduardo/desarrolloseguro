# Renovación visual de las páginas estáticas

## Estado

Renovación general implementada y verificada localmente. La portada queda en
revisión visual completada frente a la lámina aportada por el desarrollador.
El copy vigente de portada y navegación se define en
[`home-audience-impact-sections.md`](home-audience-impact-sections.md); puede
actualizarse sin alterar esta guía visual ni los estilos aprobados.

## Objetivo

Aplicar el sistema visual elegido para la nueva portada de DesarrolloSeguro.org
a las demás páginas estáticas públicas, manteniendo el foco en el proyecto y sus
contenidos. El analizador ético de webs forma parte de una iniciativa de
software ético; su vista de análisis e informe queda fuera de esta renovación.

## Alcance

Actualizar las vistas estáticas incluidas por
`apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs`:

- Portada: `desarrollo-seguro/index.html`.
- Navegación editorial y páginas principales: `actualidad.html`,
  `metodologia.html`, `privacidad.html`, `sello.html`, `para-personas.html` y
  `para-empresas.html`.
- Los seis artículos enlazados desde Actualidad, en
  `desarrollo-seguro/actualidad/`.
- Las páginas estáticas auxiliares `politica-de-privacidad.html` y
  `verificar.html`, manteniendo su comportamiento existente.

No modificar `/app/`, su análisis, informes, estados, lógica, API ni contenido.
La instrucción posterior de producto en
[`home-audience-impact-sections.md`](home-audience-impact-sections.md)
actualiza el copy estático y la navegación pública sin cambiar el sistema
visual. Ese criterio posterior prevalece sobre las limitaciones de copy
provisional de esta renovación.

## Especificación de la portada basada en la lámina seleccionada

- Mantener una navegación uniforme en vistas estáticas con estos cinco destinos
  y en este orden: Inicio, Qué hacemos, Para personas, Para empresas y
  Actualidad. Para personas y Para empresas son páginas independientes. El enlace
  activo se marca con `aria-current="page"`; la acción del encabezado lleva al
  analizador y se denomina «Analizar una web».
- Reemplazar el contenido actual de portada por cinco franjas: hero fotográfico
  con titular y dos acciones; resumen del proyecto con cuatro hitos; cuatro
  tarjetas de áreas; banda fotográfica de comunidad; cierre de participación.
- El texto de portada se rige por
  [`home-audience-impact-sections.md`](home-audience-impact-sections.md):
  identifica el analizador ético, los servicios de análisis profundo,
  adecuación y desarrollo desde cero, y el interés para personas y empresas.
- Conservar el acceso al analizador público en `/app/`. Las explicaciones de
  método, privacidad, límites e informes se agrupan bajo «Qué hacemos». Las acciones de
  iniciativa y comunidad usan anclas de la propia portada y el correo de
  contacto ya publicado en la política de privacidad.
- No presentar una cita de una persona inexistente como testimonio. La banda
  fotográfica puede comunicar el propósito del proyecto con texto editorial sin
  comillas ni atribución.
- Usar el logotipo local y reutilizar las imágenes locales
  derivadas de la maqueta de referencia, optimizadas a JPEG. No cargar medios
  externos.
- Mantener el patrón SCSS, los cuatro colores, cuatro tamaños tipográficos,
  tres tokens de espaciado, menú sticky y acciones accesibles.
- El contenido editorial vigente se define en
  [`home-audience-impact-sections.md`](home-audience-impact-sections.md); no se
  considera provisional por derivar de la lámina visual.
- Retirar las flechas decorativas de todos los botones. Todas las acciones con
  apariencia de botón usan coral como fondo en reposo y texto centrado. En hover
  se invierten fondo y texto respecto al estado de reposo, aparece un borde de
  1 px del color del texto en reposo y una sombra suave; no oscurecer ni
  desplazar el botón.
- Usar en los títulos la familia tipográfica nativa `system-ui` con fallback
  sans-serif; no añadir una fuente remota o dependencia nueva.
- Añadir a las seis cards del índice de Actualidad una fotografía editorial
  propia, local y optimizada, generada para el tema de cada artículo. Limitar
  estas imágenes y las de portada a 960 px y recomprimirlas para las dimensiones
  de presentación. Mantener el patrón de imagen a sangre y cuerpo claro de las
  cards de la portada, sobre el campo carbón de ancho completo usado por la
  retícula de áreas de la home para que destaquen sobre el fondo de página.

## Reglas visuales

- Conservar el SVG actual del logotipo y su color turquesa; mostrarlo sobre un
  fondo claro que mantenga su contraste.
- Limitar la interfaz a cuatro colores: marfil cálido, carbón, turquesa oscuro y
  coral. Usar un coral lo bastante oscuro para que los botones admitan texto
  blanco cálido legible.
- Limitar la tipografía a cuatro tamaños de texto y el espaciado a tres tokens:
  16, 32 y 64 píxeles. En móvil se reducen los tokens de forma consistente.
- Mantener el mismo padding exterior entre bloques ordinarios y el mismo padding
  interior dentro de ellos. El contenido de las cards utiliza la mitad del
  padding de sección.
- Usar hasta cuatro columnas para las cards en escritorio y adaptar el número
  de columnas a pantallas menores. Las imágenes de cabecera de cards llegan a
  sangre hasta los bordes superior y laterales.
- Las acciones de card se presentan como botones visuales coral, con texto
  blanco y ancho uniforme limitado al ancho interior de la card. Como navegan
  a destinos distintos, se implementan como enlaces con apariencia de botón.
- El menú principal es sticky. Solo se subraya la sección actual; en los
  artículos, la sección actual es Actualidad. Las demás opciones no tienen
  subrayado permanente. El estado actual también se expresa semánticamente.
- Mantener el contenido responsive, foco visible, teclado y movimiento reducido.
- Las hojas de estilos se escriben exclusivamente en SCSS. No añadir librerías,
  fuentes remotas, recursos externos, cookies, analítica ni seguimiento.

## Secuencia de trabajo

1. Acordar este alcance y patrón visual.
2. Aplicar el encabezado compartido, navegación actual y portada. Verificar su
   integración con el generador de activos públicos.
3. Adaptar en cambios pequeños y revisables metodología, privacidad y sello,
   reutilizando los mismos tokens y anatomía de página.
4. Adaptar el índice de Actualidad y sus seis artículos, marcando Actualidad
   como sección activa en los artículos.
5. Adaptar política de privacidad y verificación sin cambiar sus funciones.
6. Reemplazar la portada según la lámina seleccionada y, al cambiar el
   posicionamiento, actualizar solo el copy y los destinos autorizados sin
   alterar los estilos ni el comportamiento de `/app/`.
7. Completar la documentación humana en `doc/`, actualizar `wanna-bes.md` solo
   si allí figura esta renovación, y ejecutar las comprobaciones locales.

Cada etapa debe dejar el resto de rutas compilables. No iniciar una etapa antes
de acordar el plan completo.

## Criterios de aceptación

1. Las quince páginas estáticas del alcance usan la misma identidad visual,
   navegación, tipografía y reglas de espacio. La portada conserva las franjas
   visuales de la referencia seleccionada y usa el copy vigente del proyecto.
2. En cada página solo el enlace correspondiente a la página o sección actual
   tiene subrayado permanente y `aria-current="page"`; en artículos se marca
   Actualidad. `/app/` no señala una página pública como actual.
3. El encabezado permanece sticky durante el desplazamiento sin tapar anclas ni
   contenido enfocado.
4. Las cards de portada presentan cuatro áreas, con fotos a sangre y acciones
   alineadas de ancho uniforme; el botón de participación usa coral con texto
   blanco cálido legible.
5. Se conservan los contenidos funcionales y destinos editoriales necesarios;
   la navegación pública sigue el mapa aprobado en
   [`home-audience-impact-sections.md`](home-audience-impact-sections.md), y
   funcionan los recorridos entre portada, «Qué hacemos», las vistas de público
   y Actualidad.
6. La maquetación funciona en móvil y escritorio, no recorta la navegación,
   mantiene foco visible y respeta `prefers-reduced-motion`.
7. El build público genera todas las rutas estáticas del alcance con referencias
   locales válidas y sin cargar recursos de terceros.
8. No hay cambios en `/app/`, motor, informes, API, persistencia o backend.
9. Antes de cualquier push, Lighthouse de laboratorio obtiene al menos 96 en
   Rendimiento, Accesibilidad y Buenas prácticas tanto en móvil como en
   escritorio, y pasan los demás gates locales aplicables.

## Verificación

- `pnpm --filter @desarrolloseguro/web build` compila el sitio público y genera
  los activos con hash.
- `node scripts/test-public-site-pages.mjs` pasa; comprueba el sistema de
  tokens, la navegación actual y las acciones de las tarjetas.
- Lighthouse local, sin peticiones a servicios externos: 26 ejecuciones (13
  rutas × móvil/escritorio), todas con Rendimiento, Accesibilidad y Buenas
  prácticas ≥96. Resultado mínimo: Actualidad móvil 96/100/96; portada móvil
  98/100/96. Las demás rutas lograron 100/100/96 o superior.
- Las capturas finales de portada escritorio y Actualidad móvil no presentan
  desbordamiento horizontal ni errores de página. La revisión visual está
  registrada en `design-qa.md`.
- `git diff --check` pasa.
- No se modificó `/app/`, motor, informes, API, persistencia o backend.
