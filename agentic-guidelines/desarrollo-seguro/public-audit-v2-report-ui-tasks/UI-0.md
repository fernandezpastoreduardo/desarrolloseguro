### UI-0 · Lámina de las vistas V2

- **Objetivo:** prototipo estático para que el desarrollador apruebe la dirección visual antes de implementar (D12). El orquestador se lo presenta.
- **Archivo:** nuevo `agentic-guidelines/desarrollo-seguro/references/vista-informe-v2-v1.html`. Prototipo autocontenido: el CSS y el JS en línea están permitidos solo en `references/`.
- **Dirección (D-UI-5):** lenguaje de `references/vista-informe-v1.html` (anillos, fichas, tarjetas) y tokens §8 de `site-redesign-escaner-vivo.md`. Sin ventanas modales para lo legal. «Zona pantalla» oscura (`--ds-screen-*`) para los pasos del progreso, en ambos temas.
- **Contenido:**
  1. Vista «Solicitar análisis» y vista «Consultar historial», separadas (D-UI-10).
  2. Vista de progreso (spec §6.1): siete pasos en estados «Superado», «En curso», «Incompleto», «Pendiente» y «No se completó». Una variante «terminado» que muestra el aviso de apertura del informe.
  3. Vista de informe con los bloques de la spec §6.2 en orden, **sin índice ni anclas** (D-UI-4), con:
     - un incumplimiento legal acreditado siempre visible, en rojo D7;
     - un pendiente de confirmar;
     - el recorrido de las cuatro fases;
     - fichas de cookies y terceros;
     - el bloque de interés legítimo;
     - un bloque «No medido»;
     - un bloque futuro de rendimiento;
     - «Evaluación global: N de 100» (D-UI-7);
     - detalle técnico en plegables cerrados (D-UI-8).
  4. Estados vacío y de error.
  5. Botón de tema; ancho móvil y de escritorio.
- **Copy:** títulos y textos breves en lenguaje llano; el contenido de los plegables, en técnico (D-UI-6). Los textos jurídicos se copian literalmente de `apps/desarrollo-seguro/core/src/public-audit-published-copy-v1.ts` y de `public-audit-v2-legitimate-interest-options.md` (texto de la pieza A). Cada rótulo nuevo de interfaz se marca con `<!-- copy nuevo -->`.
- **Datos:** solo dominios `*.example`, con la etiqueta visible «Ejemplo».
- **Aceptación:** abre sin red; contraste AA anotado al final del archivo, como en T1 del rediseño; ninguna `<a href="#…">` dentro del informe.
- **Verificación:** capturas 390/1440 × claro/oscuro con Playwright; ninguna petición externa.
- **No tocar:** nada fuera de `references/`.
