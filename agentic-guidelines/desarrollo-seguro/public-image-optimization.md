# Optimización de imágenes de páginas estáticas

## Objetivo

Reducir el peso de descarga de las imágenes de las páginas estáticas sin alterar
su composición ni sus dimensiones en píxeles y sin degradación visual
perceptible. Mantener una dirección editorial coherente sin repetir escenas que
no representen el contenido de cada sección.

## Alcance

- Seis imágenes de home en `desarrollo-seguro/assets/home/`.
- Dos fotografías hero de público en `desarrollo-seguro/assets/audiences/`.
- Seis imágenes editoriales en `desarrollo-seguro/assets/actualidad/`.
- Referencias HTML, dimensiones intrínsecas declaradas y lista de activos
  incluidos por `apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs`.
- No se cambia el contenido, el recorte, la posición CSS, las rutas, ni la
  presentación del analizador o informe de dominios.

## Requisitos

1. Usar Squoosh.app mediante Computer Use o un conector válido cuando esté
   disponible. Si no está disponible, usar una herramienta local adecuada, de
   acuerdo con `AGENTS.md`. No enviar las imágenes a otros servicios externos.
2. Conservar exactamente las dimensiones originales y los JPEG fuente:
  - Las cinco imágenes de home en formato 960 × 640, las dos fotografías de
    público y las seis imágenes editoriales: 960 × 640 px.
   - La banda fotográfica de home: 960 × 540 px.
3. Generar variantes WebP locales de las mismas dimensiones y comparar peso y
   calidad con el JPEG fuente. No subir de escala las imágenes ni cambiar su
   relación de aspecto.
4. Servir WebP cuando el navegador lo acepte y conservar el JPEG como respaldo
   mediante `<picture>`.
5. Declarar en HTML el ancho y alto reales de cada recurso. Mantener prioridad
   alta para el hero y la tarjeta editorial principal; cargar de forma diferida
   las imágenes que no aparecen al inicio de su página.
6. La carga no debe introducir saltos de layout, errores en los recursos ni
   cambios visibles de color, encuadre o detalle. No añadir dependencias,
   fuentes, solicitudes externas o código de terceros.
7. Elegir cada escena por el texto y título que acompaña: representar acciones,
   lugares y situaciones reconocibles del tema. Se pueden incluir personas,
   pero no reutilizar el mismo reparto, mesa, portátil u oficina como solución
   genérica para páginas distintas.
8. Dar unidad al conjunto con luz natural suave, tonos cálidos y neutros,
   vegetación y acentos turquesa oscuro cuando encajen. Variar composición,
   distancia, personas y entorno; la unidad viene de la dirección artística,
   no de hacer imágenes casi idénticas.

## Criterios de aceptación

- Las catorce imágenes WebP conservan las dimensiones exactas de su original.
- Los archivos WebP reducen el total de bytes descargados en navegadores con
  soporte WebP, sin artefactos perceptibles al compararlos a su tamaño de
  presentación.
- Las catorce imágenes muestran escenas distintas y pertinentes a sus secciones,
  con dirección editorial consistente y sin repetir una escena de oficina como
  motivo genérico.
- Los JPEG originales siguen disponibles como fallback.
- El generador público incluye todos los recursos referenciados y compila las
  quince páginas estáticas.
- La carga inicial da prioridad al hero y a la imagen principal de Actualidad;
  el resto conserva carga diferida.
- No se modifica `/app/`, el motor, los informes o cualquier otro servicio.

## Verificación y documentación

- Registrar dimensiones y bytes antes y después por imagen.
- Inspeccionar visualmente los WebP y las páginas de home y Actualidad en
  escritorio y móvil.
- Verificar rutas, fallback, prioridad y carga diferida en el build público.
- Tras verificar, resumir el cambio en `doc/` y conservar esta especificación
  como procedimiento para las imágenes públicas.
