# Revisión visual de las páginas estáticas

## Referencia y captura

- Referencia: lámina de portada adjunta por el desarrollador en la conversación.
- Captura local: viewport de 864 × 1000 px, página completa, tras cerrar el aviso inicial.
- Captura guardada durante la revisión: `/private/tmp/ds-home-refined-final.png`.
- Captura actual de escritorio, portada: `/private/tmp/ds-home-final.png`.
- Captura actual móvil, Actualidad (390 × 1000 px):
  `/private/tmp/ds-actualidad-mobile-final.png`.
- Contraste actualizado de Actualidad: escritorio `/private/tmp/ds-actualidad-desktop-contrast-final.png`
  y móvil `/private/tmp/ds-actualidad-mobile-contrast-final.png`.

## Resultado

- La portada conserva las cinco partes principales de la lámina: hero, resumen
  del proyecto con cuatro hitos, cuatro áreas en columnas, banda de comunidad
  y cierre de participación.
- El titular conserva los saltos de línea de la referencia en el ancho de
  escritorio revisado. Las imágenes ocupan el ancho de las cards y las acciones
  se muestran como botones coral de ancho uniforme, alineados al pie. Mantienen
  elemento enlace por sus destinos de navegación.
- El logo, las cinco secciones del menú, el CTA de cabecera y el pie existentes
  se mantienen. El menú usa dos filas a este ancho por el formato actual del
  logo y las etiquetas.
- La composición no desborda horizontalmente. La captura de navegador no mostró
  errores de página.
- La revisión editorial del texto provisional queda para una iteración posterior.

## Ajustes compartidos y Actualidad

- Las páginas mantienen el logotipo y la navegación actuales. Los títulos usan
  `system-ui`; no se descarga la fuente Fredoka ni se incorpora otra
  dependencia tipográfica.
- Todas las acciones visuales de botón usan coral, texto centrado y no muestran
  flechas decorativas. En hover pasan al fondo marfil con texto coral, borde
  coral de 1 px y sombra suave.
- Actualidad muestra seis imágenes editoriales locales, una por tarjeta, con
  imagen a sangre y cuerpo marfil como en las cards de la portada. El campo
  carbón de la retícula las separa del fondo general. Las imágenes se han
  limitado a 960 px y recomprimido para reducir las descargas móviles.
- En escritorio y móvil no aparece desbordamiento horizontal. La captura móvil
  conserva la navegación sticky y muestra la tarjeta editorial con su imagen.
- La carga de las seis imágenes se comprobó recorriendo la página; las imágenes
  inferiores usan carga diferida.
- Lighthouse local completó las 13 rutas estáticas en escritorio y móvil
  (26 ejecuciones). Todas superan los gates: Rendimiento mínimo 96 (Actualidad
  móvil), Accesibilidad 100 y Buenas prácticas 96.
- El build público, `node scripts/test-public-site-pages.mjs` y
  `git diff --check` pasan.
- Tras ajustar el hover y el contraste de la retícula, Lighthouse volvió a pasar
  en las 26 ejecuciones: Actualidad móvil 96/100/96 y portada móvil 98/100/96;
  las demás rutas 100/100/96 o superior.
- `/app/`, el motor de análisis y los informes de dominios quedan fuera de esta
  renovación.

## Resultado final

final result: passed
