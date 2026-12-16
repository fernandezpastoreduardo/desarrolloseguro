# Observación de navegador antes de elegir (V2)

Módulo del worker que abre la portada de un sitio en un navegador nuevo y registra qué queda almacenado y qué peticiones de terceros se producen **antes de que el visitante haga ninguna elección** sobre cookies.

## Qué observa

- Cookies: nombre, dominio, atributos `Secure`, `HttpOnly` y `SameSite`, y si son de sesión.
- Almacenamiento: nombres de claves de `localStorage`, `sessionStorage` y bases de `IndexedDB`, con el hostname del origen.
- Peticiones a otros hostnames: hostname, tipo de recurso, código de respuesta, resultado (completada, fallida o pendiente) y si la URL incluye un parámetro típico de identificador (`uid`, `gclid`, `fbclid`, etc.).

## Qué no hace

- No pulsa, rellena ni interactúa con ningún elemento de la página.
- No sigue enlaces.
- No guarda valores de cookies ni de almacenamiento, ni URLs completas, ni valores de parámetros, ni cuerpos de respuesta.
- No sale a internet directamente: el navegador solo puede salir por un proxy de egreso obligatorio (`http://`). Si la dirección del proxy no es válida, la observación no arranca.
- No envía ni observa peticiones que no sean de lectura (GET y HEAD) a http(s) en los puertos 80 y 443. Esas peticiones se bloquean y se cuentan como descartadas; no aparecen como terceros.
- Cada observación usa un perfil nuevo, sin datos de visitas anteriores, y lo cierra al terminar o al abortar.

## Límites

Si una lista supera 400 elementos, la observación termina como fallida con el código `request_budget_exceeded`. No se entrega una lista recortada. Lo mismo ocurre con más de 1000 peticiones o más de 64 MiB recibidos. El tiempo total máximo es de 120 segundos; si se agota, el resultado es `navigation_timeout`. Estos límites coinciden con los de la V1.

## Resultado

La observación devuelve `observed` con sus listas, o `failed` con un código:

| Código | Significado |
| --- | --- |
| `invalid_target` | La dirección no es http(s) o su host no se puede normalizar. No se abre ningún navegador. |
| `invalid_proxy` | El proxy de egreso no es una dirección `http://` válida. No se abre ningún navegador. |
| `browser_launch_failed` | No se pudo lanzar el navegador o crear el contexto o la página. |
| `navigation_timeout` | La observación superó su tiempo total (120 segundos como máximo). |
| `navigation_failed` | Otro fallo al cargar la portada. |
| `observation_read_failed` | Falló la lectura de cookies o del estado tras la carga. |
| `request_budget_exceeded` | Se superó algún límite de 400 elementos, 1000 peticiones o 64 MiB recibidos. |
| `observation_aborted` | La señal de cancelación llegó en cualquier etapa. |

Nunca lanza excepciones hacia quien la llama.

## Diagnóstico interno cuando el navegador no llega al informe

El informe público no cambia: si la observación no llega a él, la etapa de captura publica su causa cerrada de siempre (`capture_timeout`, `capture_protocol_failed`, `capture_budget_exceeded` o `capture_observation_incomplete`).

Además, el procesador conserva un diagnóstico interno con una lista cerrada de códigos: los de fallo de navegador de la tabla anterior, los de transporte con el coordinador (`coordinator_unreachable`, `coordinator_socket_untrusted`, `coordinator_request_aborted`, `coordinator_response_too_large`), los de contrato (`coordinator_response_invalid`, `contract_violation`, con el código concreto del contrato) y `observation_unexpected_error` para lo que no estaba previsto. El bucle del worker lo emite por su canal interno de diagnóstico y no lo guarda en el informe ni en la base de datos. Nunca contiene URLs, valores ni texto libre.

## Limitaciones

- Frames que no exponen su almacenamiento se descartan y cuentan en `discardedEntries`.
- Los duplicados de cookies (nombre y dominio) y de almacenamiento (tipo, clave y origen) se conservan una vez, la primera. Las repeticiones cuentan en `discardedEntries`.
- Si la portada redirige a otro host, las peticiones a ese host final no cuentan como de terceros. Sus cookies no se atribuyen como primera parte. Esto solo produce falsos negativos, nunca acusaciones.
- Las ventanas emergentes abiertas por la portada se cierran. El contexto no admite descargas y bloquea service workers.
- El tiempo de lanzamiento del navegador cuenta dentro del mismo tiempo total. Si se cancela durante el lanzamiento, el navegador que se devuelva se cierra.
- Las peticiones bloqueadas no se describen como hechos. Por eso una portada que depende de balizas POST puede mostrar menos terceros de los que intenta cargar.

## Estado

Módulo aislado con pruebas unitarias y una prueba con Chromium real. Lo usa el procesador con navegador, que está implementado pero **no está registrado** en el worker de producción. Por eso hoy su salida no aparece en ningún informe ni hallazgo.

Para el contrato técnico y las reglas de implementación, véase `agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-observation.md`.
