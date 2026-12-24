# API: IP cliente real tras el proxy de entrada

## Problema

En producción la API recibe todas las peticiones con `req.ip` igual a la IP del contenedor Caddy (`grumphya-proxy-1`). El límite de 60 análisis/min por IP del escáner público (`ORIGIN_LIMIT`) cuenta, por tanto, a todo el público como un solo cliente.

## Cadena real

1. Visitante.
2. Caddy (`grumphya-proxy-1`, red externa `development-security-ingress`, subred 172.28.0.0/24). No tiene `trusted_proxies`. Envía `X-Forwarded-For` con la IP real del visitante.
3. nginx (contenedor `web`, redes `development-security-ingress` y `development-security-edge`). No tiene `real_ip`. Reenvía `X-Real-IP $remote_addr` y `X-Forwarded-For $proxy_add_x_forwarded_for`, así que añade como última entrada la IP de Caddy.
4. API (redes `development-security-edge` y `development-security-backend`, subred de edge 172.29.0.0/24). Su `DS_TRUSTED_PROXY_CIDRS` valía `172.29.0.0/24`, que solo cubre a nginx.

Express recorre `X-Forwarded-For` de derecha a izquierda y se detiene en la primera IP no confiable. La entrada de la derecha es la IP de Caddy (172.28.x), que no es confiable, así que `req.ip` queda fijado a Caddy.

## Decisión (opción A)

Añadir la subred de la red de entrada a la lista de confianza de la API:

```
DS_TRUSTED_PROXY_CIDRS: 172.29.0.0/24,172.28.0.0/24
```

- La API solo es alcanzable desde nginx en la red de edge. La confianza adicional se limita a los peers de la subred de ingress, es decir, a los dos contenedores que están allí: `web` y Caddy.
- La subred de ingress es externa al repositorio. La crea el VPS y su rango actual es 172.28.0.0/24. Si cambia, hay que actualizar `DS_TRUSTED_PROXY_CIDRS` en `compose.production.yaml`.
- No se modifica Grumphya ni su Caddy.
- La API no depende de un valor por defecto: sin la variable no confía en ningún proxy (comportamiento ya existente).

## Riesgos

- **Suplantación de `X-Forwarded-For`.** Un contenedor dentro de `development-security-ingress` podría enviar a la API un `X-Forwarded-For` falso que aparezca como cliente de confianza. Hoy solo hay dos contenedores en esa red (`web` y el Caddy de Grumphya). Caddy sobrescribe la cabecera entrante, así que el valor que llega a nginx es el que Caddy fijó. Los visitantes no pueden alcanzar la API directamente porque no tiene puertos publicados y no está en la red de ingress.
- **Cambio de subred externa.** Si el VPS reasigna la subred, la confianza dejaría de cubrir a Caddy y el límite volvería a agruparse por Caddy (fallo seguro, no abre la API). Si se asigna a otra red un contenedor que no es de confianza, la confianza se amplía. Por eso se documenta como dependencia operativa.
- **Un primer valor falso añadido por el cliente.** Express ignora todo lo que queda a la izquierda de la primera IP no confiable. Una entrada falsa al inicio de la cadena no sustituye la IP que Caddy añadió.

## Criterios de aceptación

1. `compose.production.yaml` define `DS_TRUSTED_PROXY_CIDRS: 172.29.0.0/24,172.28.0.0/24` y un comentario indica que la subred de ingress es externa y su rango lo fija el VPS.
2. `parseTrustedProxyCidrs` acepta ese valor (lista separada por comas, sin espacios necesarios).
3. Con socket de peer `172.29.0.x` y `X-Forwarded-For: <visitante>, 172.28.0.x`, `req.ip` es `<visitante>`.
4. Dos visitantes distintos tras la misma cadena tienen buckets distintos en `PublicScanRateLimiter`: agotar el límite de uno no bloquea al otro.
5. Un `X-Forwarded-For: <falso>, <visitante>, 172.28.0.x` sigue dando `req.ip = <visitante>`.
6. La prueba del recorrido usa el limitador y el guard reales de la API (`PublicScanRateLimitGuard`, `PublicScanRateLimiter`) sobre Express real.
7. `scripts/test-development-security-compose-policy.mjs` espera el nuevo valor.
8. `doc/production.md` explica la red de ingress externa y el mantenimiento de la variable.
