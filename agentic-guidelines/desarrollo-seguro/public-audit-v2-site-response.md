# Auditoría pública V2: respuesta del sitio

Regla: cuando el sitio auditado no permite completar la auditoría, el trabajo publica un informe incompleto que dice
por qué. Nunca termina en un fallo genérico ni retiene la cola esperando una carga que no va a llegar.

## Límite publicado

El informe añade como máximo un límite de ámbito `run`, el primero de esta tabla que acrediten las sondas de
transporte o el navegador (`public-audit-v2-site-response-limitation.ts`). No cambia hallazgos ni nota.

| Límite | Evidencia |
| --- | --- |
| `site_without_ipv4` | DNS con registros AAAA y ningún A |
| `site_certificate_expired` | certificado caducado |
| `site_certificate_invalid` | certificado no válido o de otro nombre |
| `site_redirect_loop` | la sonda de cabeceras agota las redirecciones o repite destino |
| `site_access_denied` | 401 o 403 |
| `target_rate_limit` | 429 |
| `site_server_error` | 5xx confirmado |
| `site_homepage_not_html` | el navegador descarga la portada (`navigation_download`) |
| `site_response_timeout` | las sondas o la navegación agotan el plazo |
| `site_connection_interrupted` | la conexión se corta antes de completar la carga |

## Comportamiento asociado

- Un destino de redirección repetido es `redirect_limit_exceeded`, no `transport_failed`.
- Si el documento principal falla después de la respuesta HTTP, la observación termina como `navigation_failed` con
  causa `navigation_connection_failed` sin esperar el presupuesto de carga (120 s). `ERR_ABORTED` no cuenta: es una
  navegación sustituida por la propia página.
- Un corte de nuestra red no se publica como del sitio (2026-12-26). Con `navigation_network_changed` o
  `navigation_local_network_down` no se publican `site_response_timeout` ni `site_connection_interrupted`.
  `site_connection_interrupted` exige además que el navegador declare `navigation_connection_failed`: los huecos de la
  sonda de cabeceras no distinguen de qué lado fue el corte y, solos, no atribuyen nada. Un documento principal cortado
  sin error `net::` queda como `navigation_other_error`.
- El motivo del certificado se conserva también cuando se sondean las versiones de TLS.
- Las causas `baseline_*` del informe tienen texto propio en la web.
- Las protecciones de egreso no cambian. El proxy cierra un túnel tras 5 s sin tráfico, así que un sitio muy lento
  se ve en el navegador como conexión fallida; la sonda, con su propio plazo, lo clasifica como `site_response_timeout`.

## Textos

Los de los límites y los de las causas `baseline_*` son provisionales y están pendientes del abogado.

## Abierto

- Con 401, 403, 429 o 5xx los hallazgos de cabeceras y la captura proceden de la página de denegación o error. El
  límite lo declara; decidir si deben suprimirse es una decisión de producto.
- Si todas las sondas quedan vacías (por ejemplo, DNS que no resuelve) el trabajo falla como hasta ahora
  (`network_run_failed`, causa no determinada). No forma parte de este cambio.
