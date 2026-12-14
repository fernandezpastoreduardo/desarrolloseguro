# Portada y lista de artículos relacionados

## Objetivo

Mejorar la lectura y navegación de las páginas de detalle de Actualidad con una
portada fotográfica con titular superpuesto y una lista lateral de artículos.

## Alcance

- Las seis páginas de artículo bajo `desarrollo-seguro/actualidad/`.
- Las seis imágenes editoriales ya usadas por sus tarjetas en la portada de
  Actualidad; se conservan los archivos y dimensiones existentes y se ofrece
  WebP con JPEG de respaldo.
- En el detalle no se muestra la etiqueta/categoría ni la línea de autor y
  fecha que aparecían debajo de la portada.
- No se modifican la página índice de Actualidad, el contenido editorial, las
  fuentes, el análisis de dominios ni otras páginas.

## Comportamiento

1. Cada página comienza su contenido editorial con la foto que ya representa
   ese artículo en la tarjeta de Actualidad.
2. El titular aparece sobre la parte inferior de la imagen, con un degradado
   oscuro y contraste suficiente para seguir legible en distintos encuadres.
   El texto alternativo describe la foto; la foto no duplica el titular para
   lectores de pantalla.
3. En escritorio, el artículo ocupa la columna principal y una columna derecha
   muestra «Últimos artículos»: miniatura y título enlazable para cinco
   artículos.
4. El orden corresponde al orden editorial de las tarjetas de la portada de
   Actualidad. Se excluye el artículo abierto y se completa la lista con los
   siguientes elementos del orden hasta tener cinco.
5. En móvil, la lista aparece después del contenido del artículo.
6. La lista usa enlaces locales, texto visible con foco, imágenes con tamaño
   declarado y carga diferida. No añade dependencias ni JavaScript.

## Criterios de aceptación

- Los seis detalles muestran su imagen correspondiente y el título legible
  encima.
- Cada detalle ofrece cinco enlaces distintos al artículo abierto, ordenados
  con el criterio editorial acordado.
- En escritorio, la lista queda a la derecha; en móvil, después del artículo,
  sin desbordamiento horizontal.
- Se conservan el contenido, las fuentes, el pie, las acciones y
  los enlaces que ya tenía cada artículo.
- El HTML mantiene un solo `h1` por página y las miniaturas tienen texto
  alternativo vacío cuando son decorativas y dimensiones explícitas; el enlace
  expone el título del artículo como nombre accesible.
