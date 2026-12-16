# Encabezado de la portada de Actualidad

> **Sustituida (2026-12-16)** por T9e de
> [`site-redesign-escaner-vivo.md`](site-redesign-escaner-vivo.md) y la lámina
> aprobada `references/vista-listado-v1.html`: la tarjeta muestra la etiqueta
> antes del título y el H1 va sobre el fondo de la página, sin banda oscura.
> Se conserva como historial; no es requisito vigente.

## Objetivo

Quitar la cabecera editorial independiente de la portada de Actualidad y
presentar un único H1 dentro del bloque oscuro que contiene las tarjetas.

## Alcance y comportamiento

- Afecta solo a `/desarrollo-seguro/actualidad.html`.
- El bloque anterior con antetítulo, H1 «Lo que pasa en la red.», entradilla y
  barra de edición desaparece por completo.
- Antes de las seis tarjetas, dentro de `.news-grid`, aparece el H1
  «Actualidad, guías e información».
- El H1 ocupa toda la fila del bloque, usa el tamaño normal de los títulos de
  sección (32 px en escritorio y móvil) y texto blanco sobre el fondo oscuro.
- El orden de lectura mantiene primero el H1 y después las seis tarjetas; no
  cambian contenidos, destinos, fotografías ni presentación de las tarjetas.

## Criterios de aceptación

1. La portada contiene un único H1 con el texto especificado dentro de `.news-grid`.
2. No aparece el antetítulo, la entradilla ni la barra «EDICIÓN DIGITAL / INFORMACIÓN Y CONTEXTO».
3. El H1 ocupa las columnas completas y usa 32 px con color blanco.
4. Se conservan las seis tarjetas y sus enlaces actuales.
