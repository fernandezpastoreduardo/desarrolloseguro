# Hierba y erizo en el borde inferior

## Propósito

Capa decorativa fija en el borde inferior de la ventana: siluetas de hierba baja
y un erizo, en silueta, que pasea de lado a lado entre la hierba trasera y la
delantera. Es el elemento de identidad del isotipo del proyecto y se aprueba
tal como aparece en la lámina de referencia.

Fuente canónica: [`references/hierba-erizo-v3.html`](references/hierba-erizo-v3.html).
Cualquier cambio de forma, proporción, color, velocidad o comportamiento se
decide sobre esa lámina antes de tocar el código.

## Alcance

- Las 15 páginas estáticas de `desarrollo-seguro/*.html` y
  `desarrollo-seguro/actualidad/*.html`.
- La aplicación React `apps/desarrollo-seguro/web`, en `/app/` y en `/app/v2/`,
  montada una sola vez desde `src/app-root.tsx`.

Fuera de alcance: la maqueta de la lámina (contenido de ejemplo, botones de
tema, pausa y brisa y su JavaScript), los paneles de `/app/` y los informes.

## Comportamiento

### Hierba

- Dos capas de siluetas en SVG, generadas de forma procedural con un generador
  pseudoaleatorio sembrado (mismo algoritmo que la lámina):
  - Capa trasera: semilla 7, altura de mata entre 16 y 40 px, base de 6 px.
    Opacidad `--ds-meadow-back-opacity` (.32 en oscuro, .22 en claro). Sus
    matas van agrupadas en grupos `.sway` con una inclinación lenta de brisa,
    siempre activa en producto.
  - Capa delantera: semilla 31, altura entre 6 y 20 px, base de 3 px. Opaca y
    quieta.
- Altura de la capa completa: 64 px. Color: `--ds-meadow` (blanco en oscuro,
  negro en claro).
- La hierba se regenera al cambiar el ancho de la ventana, con un retardo de
  120 ms (antirrebote).

### Arranque diferido

- Antes de arrancar, la hierba y el erizo se pintan en su posición inicial y no
  se mueven. La animación empieza 1 s después del evento `load` de la página
  (`ANIMATION_START_DELAY_MS`), para no competir con la primera pintura ni con la
  carga. Si la página ya cargó, el arranque se programa desde el montaje.
- Mientras la animación no ha arrancado, el contenedor no tiene la clase
  `is-animated`. La brisa solo corre con esa clase (`.meadow.is-animated .sway`).
- El paso del erizo escribe la pose directamente sobre su elemento en cada
  fotograma. En la aplicación React no pasa por el estado de React, porque
  re-renderizar 60 veces por segundo bajó la puntuación de Rendimiento de
  `/app/` y de la home móvil en el laboratorio.

### Erizo

- Silueta del erizo con el mismo color que la hierba, copiada de la lámina
  (`.hog-svg`, viewBox `40 232 834 540`): la silueta del hueco de la D del
  isotipo, la mitad trasera con púas estiradas, la grupa y las cuatro patas en
  dos grupos (`hog-foot--a` y `hog-foot--b`).
- Tamaño 96 × 62 px, separación inferior de 2 px.
- Marcha con cuatro poses por pasos (`hog-foot-a`, `hog-foot-b`, `hog-bob`,
  0,6 s, `steps(1, end)`).
- Movimiento por JavaScript con `requestAnimationFrame`:
  - Velocidad de 46 px/s.
  - Pausas aleatorias de olfateo de 1,2 a 3 s, cada 6 a 14 s de marcha.
  - Al llegar a un borde se da la vuelta (`scaleX(-1)`) y espera 0,6 s.
  - El movimiento se calcula con el incremento de tiempo acotado a 0,1 s para
    que una pestaña en segundo plano no salte posiciones.
- Se sitúa entre la hierba trasera y la delantera; la delantera le tapa las patas.

### Movimiento reducido

Con `prefers-reduced-motion: reduce`:

- No hay brisa, ni animación de patas, ni bucle de `requestAnimationFrame`.
- El erizo queda quieto, mirando a la izquierda, a 72 % del ancho de la ventana.
- Al cambiar la preferencia en el sistema, el estado se actualiza sin recargar.

## Accesibilidad y puntero

- La capa es decorativa: `aria-hidden="true"`, sin texto ni foco.
- `pointer-events: none`: nunca bloquea clics, selección ni scroll.
- No introduce elementos enfocables ni anuncios de lectores de pantalla.

## Posición, capas y espacio

- `position: fixed`, `left: 0`, `right: 0`, `bottom: 0`, `overflow: hidden`.
  Como es fija, no mueve el contenido ni contribuye al CLS.
- `z-index: 10`. Queda por debajo de la cabecera (20), de los enlaces de salto
  (30 y 40) y de cualquier `<dialog>` modal, que se muestra en la capa superior
  del navegador. El menú móvil y el aviso de primera visita siguen por encima.
- `body` reserva `padding-bottom: 96px` para que el final del contenido nunca
  quede tapado por la hierba.
- Excepción en el informe público V2 (`.ds-audit-v2-report-page` presente, y
  mientras carga, con `.ds-audit-v2--loading`, para que no salte al llegar): la
  capa no es fija. Va en el flujo (`position: relative`) como remate al final de
  la página y `body` no reserva espacio, para que no tape el texto del informe al
  desplazarse, a ningún ancho. Las demás vistas no cambian. La regla vive en la
  hoja de la vista V2, no en la compartida con las páginas estáticas.

## Color y tokens

- `desarrollo-seguro/styles/_themes.scss` es el único archivo con colores
  literales. Añade:
  - `--ds-meadow`: `#ffffff` en `:root` (oscuro) y `#000000` en
    `[data-theme="light"]`.
  - `--ds-meadow-back-opacity`: `.32` en oscuro y `.22` en claro.
- El tema lo decide el mismo mecanismo de todo el sitio (`data-theme` en
  `<html>`), también en la aplicación React.

## Estilos

- Una única hoja SCSS compartida: `desarrollo-seguro/styles/_meadow.scss`.
  - Las páginas estáticas la incluyen desde `desarrollo-seguro/styles.scss`.
  - La aplicación React la incluye desde `apps/desarrollo-seguro/web/src/meadow/meadow.scss`,
    que solo la reenvía con `@use`.

## Implementación

- Páginas estáticas: `desarrollo-seguro/meadow.js`, script clásico en IIFE
  cargado con `defer` en cada página. Crea el DOM con `createElementNS`
  (sin scripts en línea, sin `data:`). Se registra en `publicScripts` de
  `apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs` y en las
  listas de `scripts/test-public-site-pages.mjs`.
- Aplicación React: `apps/desarrollo-seguro/web/src/meadow/`:
  - `seeded-random.ts` y `grass-generator.ts`: generación pura de la hierba.
  - `hedgehog-walker.ts`: paso puro de posición, dirección y pausas.
  - `hedgehog-geometry.ts`: cadenas de la silueta, recortes y rotación de patas.
  - `meadow-grass-layer.tsx`, `meadow-hedgehog.tsx`: SVG.
  - `use-walk-loop.ts`, `use-reduced-motion.ts`, `use-debounced-viewport-width.ts`: hooks.
  - `meadow.tsx`: composición. Se monta una vez en `DevelopmentSecurityApp`.
  - `use-deferred-start.ts`, `use-hedgehog-walk.ts`, `hedgehog-pose.ts`: arranque
    diferido, bucle de animación y escritura de la pose.

### Duplicación deliberada de la geometría

El sitio estático no tiene empaquetador, así que la silueta del erizo, los
recortes (`clipPath`) y los valores de la grupa se duplican en
`desarrollo-seguro/meadow.js` y en `hedgehog-geometry.ts`. Ambos archivos
apuntan a la lámina v3 como fuente canónica. Un cambio de geometría se hace en
la lámina y se replica en los dos sitios en el mismo commit.

### Identificadores

Los `id` del SVG (`hog-shape`, `hog-clip-*`) son únicos en el documento. Solo
hay una capa de hierba por página.

## Criterios de aceptación

1. Las 15 páginas estáticas cargan `/desarrollo-seguro/meadow.js` con `defer` y
   muestran una sola capa `.meadow`.
2. `/app/` y `/app/v2/` muestran una sola capa `.meadow`. En el informe público
   V2 la capa queda al final del documento y no se superpone al contenido.
3. La generación de hierba es determinista: la misma semilla produce el mismo
   resultado y las semillas 7 y 31 producen capas distintas.
4. El erizo gira en los bordes, hace pausas dentro de los intervalos indicados y
   no sale del rango de la ventana.
5. Con movimiento reducido no hay animación ni bucle, y el erizo queda quieto a
   72 % del ancho mirando a la izquierda. El cambio de preferencia se aplica sin
   recargar.
5b. La animación no empieza antes de 1 s después de `load`. Hasta entonces la
   hierba y el erizo están en su pose inicial.
6. La capa es `aria-hidden`, tiene `pointer-events: none` y no intercepta clics
   en el contenido cercano al borde inferior.
7. La capa no genera desbordamiento horizontal: a 390 px,
   `document.documentElement.scrollWidth === innerWidth`.
8. El color sigue al tema: blanco en oscuro y negro en claro, por tokens.
9. Lighthouse de laboratorio mantiene Rendimiento, Accesibilidad y Buenas
   prácticas en al menos 96 en escritorio y móvil.
10. No hay scripts en línea nuevos. La CSP y las integridades se generan como
    en el resto de scripts públicos.
