# Navegación, tema y transparencia de cookies en páginas estáticas

## Objetivo

Actualizar los elementos compartidos de las páginas estáticas de
DesarrolloSeguro.org para que la navegación móvil, la identidad de marca y las
preferencias visuales sean claras y accesibles. Informar de forma transparente
del uso exclusivo de cookies propias técnicas o de preferencias.

## Alcance

- Las quince páginas HTML estáticas enumeradas por
  `apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs`, incluidas
  Actualidad y sus artículos.
- El aviso informativo de primera visita también aparece en `/app/`, como en su
  comportamiento histórico. Este cambio solo afecta al aviso y su persistencia;
  excluye la interfaz del analizador e informes, su lógica, API, motor y
  persistencia.
- El encabezado y el pie, tanto en escritorio como en móvil, usan la misma
  composición horizontal del isotipo aprobado y el texto «DesarrolloSeguro»:
  «Desarrollo» en el carbón del isotipo y «Seguro» en su turquesa oscuro. El
  isotipo se extrae o adapta del SVG aprobado sin redibujar ni alterar el
  símbolo. El texto usa la fuente de títulos ya aprobada para el sitio.

## Comportamiento

### Navegación

- En escritorio, los elementos del menú se alinean a la derecha del encabezado.
- En móvil, el encabezado conserva el logo a la izquierda y muestra un botón
  «Abrir menú» a la derecha. No muestra «Contactar» en ese encabezado móvil.
- El botón abre un panel de navegación que ocupa la pantalla completa, con
  fondo blanco, texto del color actual de los elementos del menú, todas las
  secciones de navegación y un botón de aspa arriba a la derecha que cierra el
  panel sin navegar.
- Se conservan destinos, estados de sección actual, semántica, operación por
  teclado, foco visible y movimiento reducido. El panel gestiona el foco y no
  permite desplazar el documento del fondo mientras está abierto.
- Los contenedores principales de contenido tienen 12 px de padding horizontal
  en móvil. Los bloques de imagen a sangre conservan ese comportamiento visual.

### Tema claro y oscuro

- El tema por defecto es claro, incluso si el sistema operativo solicita modo
  oscuro. No se escribe ninguna cookie hasta que la persona elige un tema.
- Un control accesible en la navegación estática permite elegir claro u oscuro.
  La elección se aplica de forma consistente a las quince páginas estáticas,
  incluidas tarjetas, navegación, pie, contenido editorial, foco, estados y
  diálogo informativo.
- La elección explícita se conserva durante un año mediante la cookie propia
  `ds-theme`, con `Max-Age=31536000`, sin incluir datos personales o sensibles.
  Solo contiene el valor `light` o `dark`; usa `Path=/desarrollo-seguro`,
  `SameSite=Lax` y `Secure` cuando la página se sirve por HTTPS. La cookie se
  crea o actualiza solo tras una elección explícita.
- El cambio de tema no añade dependencias, recursos remotos, analítica ni
  comunicaciones a terceros.

### Aviso informativo de cookies

- Se presenta una vez hasta que la persona lo cierra con «Entendido», tanto en
  las páginas estáticas como en `/app/`. Se puede abrir la política de
  privacidad desde el diálogo.
- La ausencia del diálogo en Actualidad y sus artículos se corrige. Se comparte
  el mismo contrato de persistencia entre el generador estático y la app.
- El cierre se conserva durante un año mediante la cookie técnica propia
  `ds-first-entry-notice-dismissed=1` con `Max-Age=31536000`, independiente de
  la cookie de tema y sin datos personales o sensibles. Usa `Path=/` para
  mantener el comportamiento común entre la web estática y `/app/`,
  `SameSite=Lax` y `Secure` en HTTPS.
- El texto informa con claridad que el sitio solo usa cookies propias técnicas
  o de preferencias para recordar el tema y que el aviso se ha cerrado; no usa
  cookies de terceros, publicidad ni analítica y no vende datos personales. La
  redacción aplicada es: «Solo usamos cookies propias técnicas: una recuerda el
  tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos
  cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no
  vendemos datos personales. Responsable: Eduardo Fernández Pastor (contacto@desarrolloseguro.org).» Debe coincidir con la política de privacidad
  publicada.
- El diálogo conserva accesibilidad de nombre, descripción, foco inicial,
  cierre por el botón y comportamiento de teclado, sin pedir consentimiento
  para cookies no esenciales ni incluir controles de aceptar/rechazar.

## Límites

- No se modifican otros dominios, marcas ni servicios.
- No se cambia el motor de análisis, informes, API, datos, persistencia de
  análisis, criterios legales o estados de `/app/`.
- No se incorporan dependencias, estilos fuera de SCSS, fuentes remotas,
  recursos externos, analítica ni cookies de terceros.
- El SVG aprobado sigue siendo la única fuente del isotipo; no se generan
  variantes que alteren sus rasgos o proporciones.

## Criterios de aceptación

1. Las quince páginas estáticas muestran el lockup horizontal aprobado y un
   encabezado coherente; la identidad actual se mantiene legible.
2. En escritorio el menú está alineado a la derecha. En móvil no aparece
   «Contactar» en el encabezado y el menú a pantalla completa se abre, se cierra
   con el aspa sin navegar y conserva los destinos y el indicador de sección
   actual.
3. El menú y el control de tema son utilizables con teclado, lectores de
   pantalla y foco visible; el panel controla el foco y el desplazamiento del
   fondo.
4. El contenido principal deja 12 px a izquierda y derecha en móvil, sin
   desbordamiento horizontal ni alterar las imágenes intencionalmente a sangre.
5. Sin elección previa se sigue `prefers-color-scheme` (D8 de
   `site-redesign-escaner-vivo.md`) sin crear cookies. Elegir un
   tema escribe solo la cookie propia de preferencia y la selección se restaura
   tras cambiar de página y volver en otra visita.
6. El aviso aparece en todas las páginas estáticas y en `/app/` cuando no existe
   su cookie; «Entendido» lo oculta y evita que reaparezca al navegar entre
   ambas superficies.
7. El aviso y el tema no transmiten datos a terceros, no almacenan datos
   personales y respetan el mismo sistema visual en modo claro y oscuro.
8. La política de privacidad documenta las finalidades, nombres o categorías,
   duración y alcance de las cookies propias efectivamente usadas.
9. No se modifica la interfaz del analizador ni del informe. Todos los estilos
   se escriben en SCSS y no se añaden dependencias externas.
10. El build público valida las quince rutas; las comprobaciones responsive,
    teclado, contraste y Lighthouse cumplen los gates locales del proyecto.

## Orden de trabajo

1. Lockup de marca, encabezado compartido, navegación desktop/móvil y padding
   horizontal móvil.
2. Selector de tema claro/oscuro y cookie de preferencia; adaptar las trece
   páginas al tema oscuro y validar contraste.
3. Restaurar el aviso informativo en todas las superficies, sustituir el
   almacenamiento actual por cookie técnica y alinear copy y política de
   privacidad.
4. Verificar el recorrido de todas las páginas, documentar el resultado en
   `doc/` y ejecutar las comprobaciones visuales, de accesibilidad y
   rendimiento.

Cada etapa se implementa en un cambio pequeño que deja el resto de rutas
compilables. No se empieza una etapa de implementación hasta que el desarrollador
indique cuál abordar o autorice expresamente toda la secuencia.
