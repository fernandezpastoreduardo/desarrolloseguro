# Contrato del diálogo de detalle de categoría

## Propósito

Separar del portal el contenedor accesible del diálogo de detalle. El módulo
gestiona únicamente foco, cierre con Escape, cierre al pulsar el fondo y
bloqueo/restauración del scroll. El portal conserva la selección de categoría,
los textos de evaluación, los datos de evidencia y el contenido interior.

## Interfaz

`CategoryDetailsDialog` recibe:

- `detailsId`: id del contenido asociado.
- `titleId`: id del título anunciado por el diálogo.
- `title`: título visible.
- `children`: contenido existente del detalle, renderizado sin modificar.
- `onClose`: callback del portal.

El módulo no importa contratos de auditoría ni evalúa estados, puntuaciones,
criterios jurídicos, evidencia o textos explicativos.

## Comportamiento

- Renderiza un `role="dialog"` modal con `aria-labelledby`.
- Al montar, guarda el elemento enfocado y el `overflow` previo del `body`,
  bloquea el scroll, enfoca el botón de cierre y escucha Escape.
- Escape y el botón de cierre llaman a `onClose` una vez por interacción.
- Pulsar el fondo cierra el diálogo; pulsar dentro no lo cierra.
- Al desmontar restaura el `overflow`, elimina el listener y devuelve el foco al
  elemento anterior si continúa disponible.
- Conserva las clases CSS públicas actuales para que el DOM mantenga el estilo.
- No añade dependencias, almacenamiento, red ni efectos de auditoría.

## Aceptación y pruebas

- Pruebas unitarias verifican rol/nombre accesible, foco inicial, Escape,
  botón de cierre, fondo frente a contenido, bloqueo/restauración del scroll y
  devolución del foco.
- La prueba de portal existente confirma que el detalle muestra los mismos
  criterios, evidencias y textos antes y después de extraer el contenedor.
- El diff del portal solo sustituye el wrapper por el módulo y conserva el
  contenido interior byte por byte, salvo ajustes de formato inevitables.
- Gates locales completos y el recorrido de navegador pasan antes de publicar.
