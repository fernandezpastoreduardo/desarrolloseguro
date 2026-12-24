# Vista de error interno del análisis V2

Especificación (2026-12-24). Decisión del desarrollador: «Reintentar y volver». Los fallos internos se arreglan; nunca se
desactivan banderas para ocultarlos. Sustituye, solo para el estado `failed`, al punto 4 de la sección 6.1 de
[`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md) (motivo llano + «Solicitar de nuevo»); al sondeo de
intervalo fijo y a la presentación de un trabajo fallido de
[`public-audit-v2-admission.md`](public-audit-v2-admission.md); y a los códigos de cierre del bucle del worker de
[`public-audit-v2-consent-progress-and-job-close.md`](public-audit-v2-consent-progress-and-job-close.md).

## Problema

Un trabajo `failed` se ve como una etiqueta roja con dos horas. No dice en qué paso se paró, no ofrece repetir el análisis
del mismo dominio, puede tardar varios minutos en aparecer y, mientras tanto, la página repite decenas de GET idénticos.

## Alcance

1. **Contrato del job:** un trabajo `failed` publica su última fase (`progress`), si la hubo.
2. **Worker:** el código de cierre corresponde a la fase en la que se paró, y un fallo de publicación cierra el trabajo en
   el acto.
3. **Sondeo:** intervalo creciente mientras nada cambia y parada en estado terminal.
4. **Vista de error** en `/app/v2/?audit-job=…`, con diagrama del recorrido, «Reintentar» y «Volver».

Fuera de alcance: `/app/` V1, la auditoría privada, el informe, el motor de observación, los plazos de cada etapa, el
diagnóstico interno del procesador con navegador (tarea aparte) y cualquier bandera.

## 1. Contrato del job

- `progress` es `{ stage, code }` con el vocabulario cerrado de core.
  - `running`: obligatorio (sin cambios).
  - `failed`: `{ stage, code }` de la última fase publicada, o `null` si no se conserva ninguna válida.
  - `queued`, `complete`, `incomplete`: `null` (sin cambios).
- La base de datos ya conserva `progress_json` al fallar; `ds_read_public_audit_job` lo descarta. Una migración nueva
  (`097`) redefine solo esa función, con la misma firma, permisos y `search_path`. Un `progress_json` no válido en un
  trabajo `failed` se lee como `null`: un dato antiguo no debe impedir ver el error. En `running` sigue siendo un error.
- `errorCode` se mantiene en la respuesta (contrato cerrado), pero la interfaz no lo muestra.
- La web acepta `failed` con y sin `progress`, de modo que funciona con una API o una base de datos anteriores.
- **Despliegue (comportamiento aceptado, pendiente de confirmación del desarrollador).** El sentido contrario no es
  compatible: la web anterior exige `progress` nulo salvo en `running` y trata la respuesta de la API nueva como un error
  permanente. Afecta a las pestañas abiertas antes del despliegue cuyo trabajo falle después: en lugar del fallo ven
  «No se pudo comprobar el estado de este análisis…», con salida. Recargar lo corrige (el HTML va con `no-store`).
  Cambiar el orden de despliegue de API y web no lo evita.

## 2. Worker: cierre temprano con código de etapa

El bucle recuerda la última fase aceptada. Cuando el procesador lanza, agota el plazo o no confirma la parada, el código
de cierre sale de esa fase:

| Última fase publicada | Código de cierre |
|---|---|
| ninguna, `target_resolution`, `navigation`, `capture` | `capture_failed` |
| `deterministic_checks` | `deterministic_check_failed` |
| `consent` | `consent_incomplete` |
| `luna_analysis` | `luna_unavailable` |
| `assembly` | `report_validation_failed` |

Un fallo devuelto por el procesador conserva su propio código. El progreso fuera de vocabulario y el resultado inválido
siguen cerrando con `report_validation_failed`.

**Fallo de publicación.** Antes se dejaba caducar el lease: el trabajo volvía a la cola y repetía el análisis completo hasta
tres veces antes de terminar en `lease_expired`. Ahora se detiene el heartbeat y se cierra con `persistence_failed` bajo el
mismo lease. Si la publicación sí se confirmó y solo se perdió la respuesta, el trabajo ya no está `running`: el cierre se
rechaza sin efecto y el informe publicado se conserva. No hay reintento automático de la publicación: lo pide la persona.

**Límite.** Si el worker muere o pierde la base de datos no puede escribir el cierre. Sigue actuando la recuperación de
leases (cada 30 s, hasta 3 intentos), y solo al agotarla el trabajo termina en `lease_expired`.

## 3. Sondeo del estado

- Módulo puro que, dado el número de respuestas seguidas sin cambios, devuelve la espera: 5 s las dos primeras; después
  crece ×1,5 (7,5 s; 11,25 s; 16,875 s) hasta un máximo de 20 s.
- «Sin cambios» es: mismos `state`, `progress.stage` y `progress.code`. Un cambio devuelve la espera a 5 s. Un error
  transitorio cuenta como respuesta sin cambios.
- La siguiente consulta se programa cuando termina la anterior: nunca hay dos en vuelo.
- Estado terminal o error permanente: no se programa ninguna consulta más.
- El seguimiento automático dura como máximo 10 minutos de espera acumulada (como hoy); después, «Seguir comprobando» lo
  reanuda con la espera inicial.

## 4. Vista de error

Sustituye por completo a la pantalla de progreso cuando el trabajo está `failed`.

### Fase en la que se paró

Regla pura, a partir de la última fase publicada:

- código `started` o `failed`: esa fase;
- código `completed`, `partial` o `unavailable`: la siguiente fase en el orden canónico; si era la última, `assembly`
  (el informe no llegó a guardarse);
- sin `progress`: no se sabe. Se dice así y no se marca ninguna fase.

Las anteriores figuran como «Superado» (mismo criterio que el progreso en curso: terminaron, sin afirmar su resultado),
la fallida como «Aquí se paró» y las siguientes como «No llegó a hacerse». Sin fase conocida, todas «Sin información».

### Contenido, en este orden

1. `h1` con el dominio y qué ha pasado; una frase que dice que la persona no ha hecho nada mal.
2. Diagrama del recorrido: las siete fases unidas por una línea, continua y en turquesa hasta la última superada,
   **rota** en la fase fallida y discontinua después. Horizontal en escritorio y vertical en móvil. Es una lista ordenada:
   cada fase lleva nombre y estado en texto; el dibujo es decorativo (`aria-hidden`).
3. Qué significa: explicación llana según la fase, sin afirmar una causa que no se conoce. Si se paró al localizar o
   visitar la web, se dice que pudo no responder o que pudo ser un problema del servicio.
4. Que no hay informe ni nota de este intento.
5. Acciones: botón **Reintentar** y enlace **Volver** (a «Solicitar análisis»). Como enlace secundario, el historial.
6. Horas de inicio y fin, como dato secundario.

### Reintentar

- Pide un análisis nuevo del mismo dominio (`POST …/analysis-requests`) y abre la vista de progreso del trabajo admitido.
  Si ya hay uno activo para el dominio, la API devuelve ese y se abre.
- Mientras se envía, el botón indica «Reintentando…», conserva el foco y no admite un segundo envío.
- Si no se admite, el mensaje llano de `describeAdmissionError` aparece junto al botón con `role="alert"` y se puede repetir.
- Nunca se reintenta solo.

### Reglas

- Ningún código interno (`lease_expired`, `capture_failed`, nombres de fase del contrato, UUID) en el texto, en atributos
  accesibles ni en atributos `data-*` nuevos, salvo `data-stage`, que ya existe en la lista de pasos.
- Los textos nuevos viven en una constante única, son **provisionales** y están en
  [`noche/T7-textos.md`](noche/T7-textos.md).
- El rojo de conducta infractora (D7) no se usa: un fallo del servicio no es una infracción del sitio analizado. La fase
  fallida usa el tono de aviso.
- SCSS con los tokens existentes, sin dependencias, sin movimiento. Tema claro y oscuro, WCAG 2.2 AA, un solo `h1`.
- La región `aria-live` del progreso sigue montada al pasar de `running` a `failed`, para que se anuncie el cambio.
- El código que solo servía al estado `failed` anterior (aviso, panel y motivos por código) se elimina.

## Criterios de aceptación

1. Un trabajo que falla tras `consent/started` se lee por la API con `errorCode` y `progress` `consent/started`; con
   `progress_json` nulo o no válido, `progress` es `null`. Comprobado contra PostgreSQL con roles reales.
2. Tabla fase → código cubierta por pruebas; un fallo de publicación termina en `persistence_failed` sin repetir el
   análisis, y una publicación confirmada no se convierte en fallo.
3. Con un estado que no cambia, en el primer minuto se hacen como máximo 6 consultas (antes 12) y como máximo 35 en
   10 minutos (antes 120). Tras un estado terminal, ninguna.
4. La vista muestra las fases superadas, la fallida y las pendientes para cada fase posible, y el caso sin fase conocida.
5. Ningún código interno aparece en el documento para ninguno de los siete `errorCode`.
6. «Reintentar» envía un único POST con el mismo dominio y navega al trabajo nuevo; con 429 o 503 muestra el motivo y
   permite repetir. «Volver» lleva a `/app/v2/`.
7. E2E headless: `running` → `failed` en vivo, reintento correcto, reintento rechazado, teclado, tema claro y oscuro, y
   390 px sin desbordamiento horizontal.
