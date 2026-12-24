# Progreso V2: pasos reales

Decisión del desarrollador (2026-12-24): el progreso muestra los pasos reales del análisis con el actual resaltado, el reloj
vivo y «duró X» al terminar; sin porcentajes ni textos sin dato; si algo falla, ese paso lo dice en lenguaje llano. No se
publican resultados por fase. Solo se usa lo que la API ya da. Sustituye a la lista de siete pasos de
`public-audit-v2-report-ui.md` §6.1.

## 1. Pasos y fases de la API

Grupos contiguos, en el orden de ejecución:

| Paso | Fases de la API |
|---|---|
| Conexión | `target_resolution`, `navigation`, `deterministic_checks` |
| Captura | `capture` |
| Consentimiento | `consent` |
| Informe | `luna_analysis`, `assembly` |

**No hay paso «Análisis».** La única fase de análisis, `luna_analysis`, no se ejecuta: el worker la publica siempre como
`unavailable`, sin `started`. Un paso propio nunca llegaría a estar «En curso», así que no se muestra.

## 2. Estado de cada paso

- Pasos anteriores al de la fase publicada: «Superado»; los posteriores: «Pendiente».
- El paso de la fase publicada está «En curso» mientras no llegue el resultado de su última fase. Con ese resultado toma
  su estado (Superado, Incompleto, No disponible, No se completó).
- Un `failed` de cualquiera de sus fases marca el paso como «No se completó».
- Última fase de un paso `completed` con el trabajo `running`: el paso siguiente se muestra «En curso».
- Avance monótono como hasta ahora.

## 3. Fallos

- El paso «No se completó» sustituye su descripción por «Este paso no se ha podido completar.» (texto provisional) y no se anima.
- La API no publica fase en un trabajo `failed`. La pantalla solo señala el paso si ella misma recibió antes un `failed`
  de esa fase; si no, todos quedan «Sin información» y el panel explica el fallo con los textos ya aprobados. No se
  atribuye el fallo al último paso visto ni se deduce de la categoría.

## 4. Criterios de aceptación

Cuatro pasos en orden; cada fase de la API cae en uno; el actual lleva `aria-current="step"`; un `failed` visto se
conserva al fallar el trabajo; sin él, ningún paso se señala; 390 y 1440 px, claro y oscuro, sin desbordamiento.
