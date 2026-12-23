# T2 — Cookie `_ttp` de TikTok activa; `ttp` inerte

Estado: especificación de la tarea nocturna T2 (rama `noche/T2`). Decisión jurídica de base: dictamen n.º 22, 3 (2026-12-23) y dictamen n.º 15, 8.2–8.3 (2026-12-22), tal como constan en `public-audit-v2-tracker-catalog.md`, secciones 8 y 9.5.

## Alcance

- Reconocimiento de la cookie `_ttp` del Pixel de TikTok como cookie de publicidad, con su nombre exacto.
- Contexto de la cookie: primera parte en el dominio del sitio anunciante (cuando el llamador indica el sitio) y tercera parte en `.tiktok.com` (dominio de cookie declarado en `cookieDomains`, separado de `hostnames`).
- Sustitución de la referencia interna «sección 9.3» en la documentación del catálogo por enlaces oficiales de TikTok.

Fuera de alcance: activar `ttp`; cambiar `ttwid`, `ttcsid_*` o `ttclid`; cambiar hosts; cambiar el clasificador; cualquier auditoría de sitios externos.

## Comportamiento

| Entrada (nombre, dominio, sitio) | Resultado |
|---|---|
| `_ttp`, `.tiktok.com` | Reconocida, `tiktok-pixel`, `advertising`, base `provider_domain` |
| `_ttp`, `.analytics.tiktok.com` | Reconocida, `tiktok-pixel`, base `provider_domain` |
| `_ttp`, `example.com`, sitio `example.com` | Reconocida, base `first_party_site` |
| `_ttp`, `example.com`, sin sitio | No reconocida (sin primera parte no hay base) |
| `_ttp`, `nottiktok.com` / `tiktok.com.evil.example` / `faketiktok.com` | No reconocida (dominio ajeno, límite de etiqueta) |
| `ttp`, cualquier dominio, con o sin sitio | No reconocida (inerte) |
| `_ttp2`, `__ttp`, `_ttp_`, `_ttpx`, `_TTP`, `_ttps`, `_tt` | No reconocidas (nombre distinto; comparación literal, sensible a mayúsculas) |
| Host `analytics.tiktok.com` / `www.tiktok.com` | Sin cambio: `tiktok-pixel` / `tiktok-social` |

Regla: `ttp` no se incluye en `cookieNames` ni en `firstPartyNames` de ninguna entrada. Permanece en `pendingVerificationCookieNames` de `tiktok-social`.

## Límites

- Reconocer `_ttp` no prueba que el sitio la instalara ni que se transmitiera nada a TikTok.
- `ttp` en la Events API es un parámetro de comunicación, no prueba de una cookie.
- No se extrapolan características de `_ttp` a `ttp` (dictamen n.º 15, 8.2, punto 6).
- La duración de 13 meses es la declarada por la fuente; la caducidad real sale de la cookie observada.

## Fuentes oficiales de referencia

- Pixel y cookies: <https://ads.tiktok.com/help/article/using-cookies-with-tiktok-pixel> (ya registrada en `sourceUrl` de `tiktok-pixel`).
- Events API (ayuda): <https://ads.tiktok.com/help/article/getting-started-events-api?lang=en>.
- Events API (portal de desarrolladores): <https://business-api.tiktok.com/portal/docs>.
- Política general de cookies de TikTok (`ttp` propia, 1 año, según su texto): <https://www.tiktok.com/legal/page/global/cookie-policy/en>.

Estas dos últimas URLs de Events API proceden de una búsqueda; no se ha leído su contenido en esta tarea. Su verificación queda registrada como pendiente en `public-audit-v2-tracker-catalog.md`.

## Criterios de aceptación

1. Las filas de la tabla anterior se cumplen en `privacy-tracker-ttp-cookie.spec.ts` (casos positivos, negativos y de cercanía de nombre).
2. `ttp` no clasifica en ningún dominio ni con ningún sitio.
3. La entrada `tiktok-pixel` mantiene `cookieNames` con `_ttp`, `cookieDomains` `["tiktok.com"]`, categoría `advertising` y duración de referencia `13 meses`.
4. El recorrido integrado (`annotateBrowserObservationWithRecognition` con el catálogo por defecto) marca `_ttp` como reconocida y `ttp` como no reconocida en las mismas observaciones.
5. `public-audit-v2-tracker-catalog.md` y `wanna-bes.md` no contienen la referencia «sección 9.3» en el contexto de `ttp`; la referencia se sustituye por los enlaces de esta especificación.
6. `tsc --noEmit`, `eslint` y `vitest` del catálogo de rastreadores en verde.

## Textos

No se introduce texto público nuevo. No hay textos pendientes del abogado en esta tarea.
