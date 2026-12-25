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

Decisión del desarrollador (lote 2, FLW2), sustituye a la versión anterior de esta sección, que no publicaba la fase.

- La API publica la fase en la que se detuvo el trabajo en el campo aditivo `failureStage`: una de las siete fases de la
  API, o `null` si el trabajo no llegó a publicar ninguna fase con progreso válido.
- El valor se fija al pasar a `failed` (trigger de la migración 104, que copia la fase de `progress_json` en la
  transición). No cambia después. Los trabajos anteriores a la migración se rellenan con la fase de su último progreso válido.
- El paso que contiene `failureStage` queda «No se completó», con la descripción «Este paso no se ha podido completar.»
  (texto provisional), y no se anima. Los pasos anteriores quedan «Superado» y los posteriores «Pendiente».
- Sin `failureStage` (`null` o API antigua), la pantalla conserva el último progreso que vio antes del fallo (retención de
  `holdStageFloor`): si ese progreso era un `failed` de una fase, su paso queda «No se completó»; si no había ninguno,
  todos quedan «Sin información» y el panel explica el fallo con los textos ya aprobados. No se deduce el paso de la
  categoría ni se atribuye el fallo al último paso visto cuando la API no ha publicado nada.
- Un trabajo `failed` que llega a la web sin `failureStage` (anterior a la migración sin progreso válido) se trata como
  `null`.

## 4. Criterios de aceptación

Cuatro pasos en orden; cada fase de la API cae en uno; el actual lleva `aria-current="step"`; con `failureStage` el paso
del fallo es «No se completó» y los anteriores «Superado»; sin él, un `failed` visto antes de fallar el trabajo se conserva
(su paso queda «No se completó») y, si no hay ninguno, ningún paso se señala; 390 y 1440 px, claro y oscuro, sin desbordamiento.

Pruebas exigidas: validador de la API (`failureStage` solo en `failed`, fase cerrada, clave ausente tratada como `null`
en la web); presentador (paso del fallo, pasos previos y posteriores); worker (la última fase anunciada se escribe antes
de `fail`, también si el procesador agota su plazo justo después); PostgreSQL (trigger y relleno de la migración 104).

## 5. Compatibilidad y orden de despliegue

- `failureStage` es aditivo. La API lo incluye solo en respuestas de trabajos `failed` con fase conocida; en el resto la
  respuesta es la de antes, sin clave nueva.
- La web acepta la clave ausente o presente.
- Orden: (1) migración 104, que no cambia ninguna respuesta; (2) web; (3) API. Con ese orden, cualquier recarga recibe la
  web nueva antes de que la API empiece a enviar la clave. Una pestaña ya abierta con la web antigua sí puede rechazar un
  trabajo fallido con fase hasta recargarse («respuesta no válida», sin datos crudos); no hay forma de evitarlo sin
  cambiar el contrato, y se acepta.
- El worker solo cambia su orden de escritura del progreso; puede desplegarse con cualquiera de los tres pasos.
