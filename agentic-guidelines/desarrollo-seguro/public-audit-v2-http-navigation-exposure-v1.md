# Exposición efectiva por navegación HTTP (V2): cambio de la sonda (especificación)

Estado: **especificación, sin implementación** (unidad I2, lote 2). No activa ningún cambio de producto, no toca el tope TLS ni `/app/`, y no modifica los informes publicados. Base: `public-audit-v2-transport-findings.md`, sección «Dictámenes 31-33» (decidido por el abogado, 2026-12-24). Compatible con `transport-trust-facts-verification-v1.md` (nodo/T1b), que decide la procedencia de la evidencia de transporte.

## 1. Objetivo

Observar dos hechos que hoy no se miden y que el dictamen 31 declara como exposición efectiva para el tope `https_redirect_missing` (50):

- **E1. Navegación que termina en HTTP:** una cadena que empieza en `http://<host>/` (o llega a ella) y cuyo último destino es `http://`.
- **E2. Redirección HTTPS→HTTP:** una respuesta HTTPS del host examinado que redirige a `http://`.

No cambia la regla de la variante A (2xx sobre `http://` sin redirigir) ni la regla de no tope para «redirección correcta HTTP→HTTPS» (dictamen 31-33).

## 2. Estado actual (verificado leyendo el código)

| Punto | Comportamiento hoy | Fuente |
|---|---|---|
| Sonda HTTP | `GET`/`HEAD` a `http://<host>:80<path>`. Solo sigue una 3xx cuyo `Location` es `https://` en el mismo host o en el par `www`, puerto 443 o ninguno, ruta en la lista permitida. Cualquier otra 3xx se devuelve tal cual con `finalScheme: "http"`. | `worker/src/pinned-http-upgrade.ts` (`validateUpgradeLocation`, líneas 318-346) |
| Redirección a `http://` | No se sigue ni se registra el destino. Para E1 el resultado es «3xx sobre http», sin saber dónde acaba. | misma función, `target.protocol !== "https:"` |
| Sonda HTTPS | Sigue redirecciones (máximo 3). Un `Location` a `http:` lanza `redirect_origin_not_allowlisted`: la sonda falla y no queda ningún rastro del destino HTTP (E2 no se registra). | `worker/src/pinned-https-transport.ts` (líneas 449-476, `MAX_REDIRECTS = 3`) |
| Hecho | `transport_http_homepage` solo si `finalScheme === "http"` y hay código numérico; el hallazgo solo con 2xx. | `worker/src/public-audit-transport-http-homepage-fact-v2.ts`; `core/src/public-audit-transport-http-homepage-v2.ts` |
| Egress | Puertos permitidos 80 y 443; autorizador de destinos públicos y lookup con DNS fijado. | `worker/src/egress-destination-policy.ts` (`ALLOWED_EGRESS_PORTS`) |
| Quién observa | `DS-HTTP-01` aparece en las sondas del ejecutor de `transport-v1` (`transport-v1-executor.ts`, líneas 65-66) y el observador HTTP llama a `requestPinnedHttpUpgrade` (`transport-v1-network-observer.ts`, línea 227-230). No he trazado la cadena completa del broker de salida. | ver nota |

Nota: la procedencia de esos valores es exactamente el problema que describe `transport-trust-facts-verification-v1.md` (sección 1): hoy el proceso de confianza acepta la forma del resultado del sandbox. Esta especificación no asume que el resultado HTTP sea verificado.

## 3. Interacción con nodo/T1b (procedencia)

Léida la rama `nodo/T1b` sin modificarla (commits `9ea2d346` y `7eb65a45`):

1. **Regla:** la traza de navegación HTTP (sección 5) es un hecho de transporte. Solo puede puntuar si la observa el proceso de confianza (R1, R2 de T1b). Un valor que venga del sandbox sin esa observación no puede activar el tope.
2. **Orden:** T1b-4 («DS-HTTP-01 (HEAD y GET) con redirecciones bajo la lista permitida») y esta especificación tocan el mismo código. **Recomendación:** T1b-4 primero; I2 se implementa sobre el observador del proceso de confianza, no sobre el resultado del ejecutor. Si T1b-4 no está integrado, I2-2 no se integra en producción (sí puede probarse en aislamiento).
3. **Egress:** T1b (R5) fija «solo el hostname del trabajo y el puerto 443» para la observación propia. E1 y E2 necesitan el puerto 80 en el tramo HTTP. **Decisión del desarrollador:** ampliar a 80 solo para la traza HTTP (recomendado, mismo autorizador y mismo lookup) o mantener 443 y no observar E1. Esta elección cambia la superficie de salida del proceso de confianza y entra en la revisión de seguridad de T1b-9 (decisión D3).
4. **Bandera:** la traza se activa tras la bandera de la verificación de confianza (o una bandera propia). Apagada: sin conexiones nuevas y resultado idéntico al golden.
5. **Fallo cerrado (R3):** si la observación propia falla, no hay presupuesto o no hay traza, el control queda `unknown` con código `verification_unavailable`. Nunca se deduce E1 ni E2 de la ausencia de respuesta.

## 4. Guardas SSRF y política de destinos (obligatorias)

Se reutilizan, sin sustituirlas, las guardas existentes:

- **G1.** Solo `createEgressDestinationAuthorizer` y `createEgressAuthorizedLookup` (DNS fijado) para cada salto. Cada salto vuelve a resolver y autorizar; no se confía en la resolución del salto anterior (anti-rebinding).
- **G2. Mismo host o par `www`.** Un salto `http://` se sigue solo si el host es el examinado o su alias `www` exacto (la misma regla que `isAllowedRedirectHostname`). Ruta dentro de la lista permitida del escaneo; ruta fuera de alcance → no se sigue.
- **G3. Puerto.** Solo 80 en el salto `http://` y 443 en `https://`. Un puerto explícito distinto, `userinfo`, `#fragmento` o barras invertidas → no se sigue.
- **G4. Otros hosts no se contactan.** Un `Location` `http://` hacia un host distinto **no se pide**: se registra su esquema y nombre de host como dato de la respuesta auditada (sección 5). Así no hay contacto con terceros ni salida nueva hacia destinos no examinados.
- **G5. Límites.** Máximo 3 saltos (igual que `MAX_REDIRECTS`), bucle detectado por par `(esquema, host, ruta)`, tiempo total dentro de los 10 s actuales (`REQUEST_TIMEOUT_MS`), tamaño por respuesta con `MAX_PUBLIC_PAGE_RESPONSE_BYTES`, sin conservar cuerpos ni cabeceras fuera de la traza.
- **G6. Presupuesto.** Cada petición y byte suma a las métricas del trabajo dentro de `getTransportBudget`. Si no alcanza, no se conecta (T1b, R5).
- **G7. Errores.** Cualquier fallo de un salto → traza `incomplete` (sección 5). No hay valores por defecto ni estado ambiguo (norma 23).

## 5. Contrato de evidencia versionado

Nuevo hecho, **aditivo**, sin cambiar `transport_http_homepage`:

- `kind: "transport_http_navigation"`, `contractVersion: 1` (campo obligatorio en el parser).
- Campos exactos: `kind`, `contractVersion`, `evidenceRef` (≤100 caracteres), `hostname`, `phase: "before_consent"`, `checkpoint: "initial"`, `observedAt` (UTC canónico), `startScheme` (`http` o `https`), `hops` (lista de 1 a 4 elementos), `outcome`.
- Cada salto: `{ scheme: "http"|"https", hostname, path, statusCode | null, locationScheme: "http"|"https"|null, locationHostname | null, followed: boolean }`. Sin cuerpo, sin cabeceras.
- `outcome` (lista cerrada): `ends_in_http_2xx` (E1 con contenido), `ends_in_http_3xx` (último salto es `Location` `http://` no seguido por G4 o por límite), `https_to_http_redirect` (E2), `https_terminal` (E1 no aplica), `incomplete`.
- Parser estricto: claves exactas, tipos, rangos (estado 100-599), combinaciones válidas (p. ej., `https_to_http_redirect` exige `startScheme: "https"` y un salto con `locationScheme: "http"`). Cualquier otra combinación falla.

**Compatibilidad con informes publicados:**

- Los informes ya publicados guardan filas `transport_http_homepage` y su hallazgo se valida con esas filas. No se reevalúan ni se migran. Su parser y validador causal no cambian.
- La fila publicada nueva (`transport_http_navigation`) se añade solo con la bandera encendida. Con la bandera apagada el golden no cambia.
- La persistencia no enumera tipos de evidencia (`ds_public_audit_reports_v2_aggregate_check`, migración 090): no hace falta migración. Confirmar con `pnpm ci:verify postgres` antes de activar.
- Un informe nuevo para el mismo host puede dar distinto resultado que uno anterior, porque mide otra cosa. Eso se registra en la presentación (fecha de observación), no se corrige el pasado.

## 6. Reglas del hallazgo y del tope (propuesta, pendiente de dictamen)

Propuesta para revisión del abogado (norma 32):

1. Tope 50 con `https_redirect_missing` si `outcome` es `ends_in_http_2xx` o `https_to_http_redirect`.
2. `ends_in_http_3xx` (E1 no concluyente en contenido): **propuesta: no tope**, se muestra como «Evaluada» sin hallazgo, hasta dictamen. El dictamen 31 habla de «navegación que termina en HTTP», no de «3xx».
3. `incomplete`, timeout, presupuesto agotado o fallo de herramienta: **no tope** (dictamen 31, último punto).
4. Redirección HTTP→HTTP a otro host con destino `http://`: **dictamen 34 (prevalece): sin tope**; es un hecho técnico sin tope. No se contacta al tercero (G4 queda como dato, no como tope).
5. Redirección correcta HTTP→HTTPS o HTTP→HTTPS a otro host: no tope (sin cambios).
6. Texto: el dictamen 34 aprueba los literales C1 «la portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS», C2 «la navegación a la portada termina en una dirección HTTP, sin cifrar» y C3 «la portada pedida por HTTPS redirige a una dirección HTTP, sin cifrar». Se usan dentro de la plantilla del tope (dictamen 31). Pendiente de confirmar: la correspondencia entre las variantes B y C de esta especificación (E1 y E2) y C2 y C3; hasta confirmarla, el texto de cada variante sigue sin asignarse.

## 7. Plan por tareas pequeñas (norma 17)

Cada tarea es un commit con código, pruebas y la documentación que cambie (norma 34). Orden recomendado por acoplamiento (norma 33):

- **I2-1 Contrato y evaluador puro (core):** parser `transport_http_navigation` v1, `outcome` cerrado, evaluador puro del hallazgo y del tope. Sin sonda. Independiente.
- **I2-2 Traza en la sonda HTTP (worker):** `requestPinnedHttpUpgrade` devuelve `hops` además de los campos actuales (campos actuales sin cambio). Sigue saltos `http://` con G1-G7. Depende de la decisión de puerto 80 (sección 3.3) para producción; las pruebas usan inyección de `lookupFactory`/`requestFactory`, como ya hacen las pruebas existentes.
- **I2-3 HTTPS→HTTP registrado (worker):** `pinned-https-transport.ts` deja de lanzar en `Location` `http:` del host examinado y lo registra como salto terminal. Otros errores de redirección siguen igual. Depende de I2-2 por el tipo de traza.
- **I2-4 Hecho y canal aditivo:** adaptador desde la traza del proceso de confianza, detrás de bandera; sin cambios en `allowedFields`, `TransportV1Evidence` ni captura.
- **I2-5 Hallazgo y tope:** cableado de `outcome` en `public-audit-v2-score-v3-source.ts`. Textos provisionales.
- **I2-6 Integración:** recorrido completo (ejecutor → proceso de confianza → agregado → informe) con bandera encendida. **Bloqueada** por T1b-4 y por la decisión D3 (salida de red del proceso de confianza).
- **I2-7 Documentación:** `doc/` solo tras verificar I2-6 y eliminar el elemento de `wanna-bes.md` si existe.

## 8. Pruebas previstas (rojo antes del código)

Rojo esperado hoy (no ejecutado en esta unidad, porque es solo especificación):

- `pinned-http-upgrade.spec.ts`: «sigue `http://` del mismo host y devuelve la traza con el 2xx final» → hoy devuelve 301 sin saltos. Rojo esperado.
- `pinned-https-transport.spec.ts` (o su spec de redirección): «`Location` `http:` del host examinado se registra como salto terminal» → hoy lanza `redirect_origin_not_allowlisted`. Rojo esperado.
- Guardas (verde o rojo según la implementación): host distinto `http://` → 0 peticiones al tercero; puerto 8080 → no sigue; `userinfo` y fragmento → no sigue; ruta fuera de alcance → no sigue; bucle A→B→A → `incomplete`; cuatro saltos → `incomplete`; autorizador deniega IP privada → sin conexión; tamaño excedido en un salto → `incomplete`; presupuesto agotado → sin conexión.
- Contrato: parser acepta las combinaciones válidas (`ends_in_http_2xx`, `https_to_http_redirect`, `ends_in_http_3xx`, `incomplete`) y rechaza claves extra, `contractVersion` distinto y combinaciones inválidas.
- Compatibilidad: `transport_http_homepage` y su validador causal pasan sin cambios; un informe publicado de fixture produce el mismo resultado.
- Core: tope solo con `ends_in_http_2xx` o `https_to_http_redirect`; sin tope con `ends_in_http_3xx`, `incomplete` y redirección correcta HTTP→HTTPS.
- Integración (I2-6): servidor de loopback con dependencias inyectadas para el destino; la bandera apagada deja el golden igual.

## 9. Riesgos

- **SSRF y rebinding:** mayor superficie de salida (más saltos, puerto 80). Mitigado por G1-G6; requiere revisión de seguridad (T1b-9).
- **Terceros:** seguir saltos a otros hosts contactaría a terceros. Evitado por G4; decisión de la sección 6.4.
- **Procedencia:** si I2 se integra antes de T1b-4, la traza puntuaría con datos del sandbox. Evitado por la regla de la sección 3.1; bloqueo de I2-6.
- **Falsos positivos por CDN o geolocalización:** una portada puede redirigir a HTTP en una región y a HTTPS en otra. Mitigación: una sola medición por análisis, nota de método y `incomplete` ante variación entre HEAD y GET.
- **Tiempo y presupuesto:** hasta 4 peticiones más por análisis y el tiempo total sigue en 10 s; revisar contra el presupuesto de 24 peticiones de `transport-v1`.
- **Texto no aprobado:** publicar variantes B y C sin dictamen. Mitigado por la sección 6.6.
- **Cambio de medición:** informes nuevos pueden diferir de los publicados. Mitigado por la sección 5 (no se reevalúa el pasado).

## 10. Decisiones abiertas (para el desarrollador o el abogado)

1. Puerto 80 en la observación propia del proceso de confianza (sección 3.3). **Desarrollador.**
2. Alcance de la traza: seguir solo mismo host/alias y registrar los demás `Location` sin contactar (sección 4, G4). **Desarrollador.**
3. Qué cuenta como exposición en E1: contenido 2xx (propuesta) o también la 3xx final sobre `http://` (sección 6.2). **Abogado.**
4. Redirección HTTP→HTTP a otro host con destino `http://`: tope con prueba del `Location` (sección 6.4). **Abogado.**
5. Literales de las variantes B y C. **Abogado.**
6. Recalcular informes publicados: propuesta, no (sección 5). **Desarrollador.**

## 11. No verificado

- No se ha ejecutado ninguna prueba nueva: esta unidad solo escribe la especificación.
- No he trazado todo el recorrido del broker de salida (`transport-v1-egress-broker.ts`); la afirmación sobre quién ejecuta DS-HTTP-01 en producción se basa en las referencias de la sección 2.
- No se ha probado contra destinos públicos ni con sondas reales.
