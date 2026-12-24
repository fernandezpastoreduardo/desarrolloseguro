# Política única de hostname para el análisis público V2

## Estado

- **Especificación** (norma 6: antes del código). Fecha: 2026-12-24.
- **Implementación:** T1 (pruebas de paridad en `core`), T3 (módulo canónico V2 en `core/src/hostname-policy.ts`, con la regla de `%`), T4 (admisión V2 y job store V2, que usan `normalizePublicAuditHostname`), T5 (lectura V2 de historial, que usa el mismo módulo) y T6 (wrappers web, `public-audit-v2-hostname-input.ts`, que mapean `hostname_percent_encoding` y mantienen `invalid_input`) están hechas.
- **Regla de `%` (sección 4): cumplida en el módulo canónico V2, en admisión V2, en el job store V2, en la lectura V2 de historial y en los wrappers web.** `scan-policy.normalizeHostname` (V1) no cambia y sigue decodificando `%`. Las pruebas de `core/src/hostname-policy-parity.spec.ts` verifican la regla sobre el módulo canónico.
- **Lectura de informe (`GET reports/:reportId`):** no recibe hostname; no hay entrada de dominio que validar, así que la regla de `%` no le aplica.
- **Decodificación de ruta HTTP (decisión del desarrollador, 2026-12-24):** se acepta la decodificación estándar de la ruta HTTP que hace el framework. La regla del «%» aplica al dominio que la persona introduce, no a la codificación de la ruta, y no se lee la URL cruda en el controlador. Por tanto `GET …/domains/ex%41mple.com/history` lee `example.com` (prueba en `api/src/public-audit-read-v2/public-audit-v2-read-hostname.http.spec.ts`). Una secuencia `%` malformada (`ex%zz`) la responde Express con su propio mensaje «Failed to decode param», que no es un código de contrato; no se cambia.

## Alcance

Validación y canonicalización del dominio que una persona introduce para pedir un análisis V2 y del dominio que se lee de un trabajo o de un informe V2. Cubre admisión (`/api/desarrollo-seguro/v1/public-audit-v2/`), persistencia del job store V2 y lectura de historial e informe. No cubre:

- `normalizeHostname` de `scan-policy.ts`: pertenece a V1 y a la compatibilidad; se retira con V1 (diferido).
- `normalizeOwnershipHostname`, la normalización de trackers, la base de conocimiento, `normalizePublicHostname` de `scan-target-url.ts` y `normalizeHostname` de `privacy-observation-matching.ts`. Tienen propósito propio (pertenencia, matching, búsqueda o URL objetivo) y no son admisión.
- Los hostnames que `provider-discovery` acepta con sufijos privados (`.lan`, `.home`, `.corp`, `.intranet`, `.private`): política de discovery.

## Entrada

1. Debe ser una cadena. Cualquier otro tipo se rechaza.
2. Se recortan espacios al inicio y al final.
3. Un punto final se quita una sola vez. Un segundo punto final o un dominio vacío se rechaza.
4. Se rechaza cualquier espacio interior y los caracteres `/ : ? # @ \`. Con ello se excluyen esquemas, rutas, puertos, consultas, fragmentos y credenciales.
5. **Regla de `%` (sección 4):** se rechaza antes de cualquier decodificación.

## Canónico

- Forma ASCII en minúsculas (IDNA, `xn--` para etiquetas Unicode). Ejemplos: `  WWW.Example.COM.  ` → `www.example.com`; `bücher.de` → `xn--bcher-kva.de`.
- Longitud total ≤ 253; cada etiqueta de 1 a 63 caracteres con `[a-z0-9]` en los extremos y `[a-z0-9-]` dentro.
- Se rechazan: IPv4 y formas numéricas ambiguas (`127.1`, `0x7f.1`, `2130706433`), IPv6, `localhost`, nombres sin punto, y los sufijos `.localhost`, `.local`, `.internal`, `.test`, `.invalid`, `.example`, `.home.arpa`, `.onion`.
- Canonicalizar es idempotente: `canónico(canónico(x)) = canónico(x)`.

Los dos mecanismos actuales (`domainToASCII` en admisión y el parser WHATWG `URL` en lectura) dan el mismo resultado en Node 26.13.1, medido en T1. La paridad depende de la versión de runtime: si cambia la versión de Node de la imagen, hay que volver a ejecutar las pruebas de paridad. El módulo único (T3) debe usar un solo mecanismo.

## Errores por capa

El código de error es contrato de API y se conserva por capa:

| Capa | Código para entrada inválida | Código para `%` (regla PROVISIONAL) |
|---|---|---|
| Admisión V2 | `invalid_hostname` | `hostname_percent_encoding` |
| Lectura V2 | `invalid_public_audit_v2_hostname` | `hostname_percent_encoding` |
| Web V2 | `invalid_input` | `hostname_percent_encoding` |

El código nuevo `hostname_percent_encoding` se propaga tal cual en las tres capas, porque no hay contrato previo que conservar. La decisión de propagarlo tal cual es de T3, no está verificada y debe confirmarse al implementar. Los códigos actuales no cambian.

## Regla de `%` — PROVISIONAL, pendiente del abogado

> **PROVISIONAL: pendiente del abogado.** Decisión del desarrollador del 2026-12-24. Puede cambiar tras el dictamen.

- Un `%` en el dominio introducido se **rechaza** con el código `hostname_percent_encoding`. No se decodifica en silencio, ni en admisión ni en lectura.
- Texto visible (provisional): «Dominio no válido: no se admiten caracteres codificados con «%». [PROVISIONAL: pendiente del abogado]».
- Esto incluye `%41` (`ex%41mple.com`), `%2E` (`example%2Ecom`) y cualquier otro `%` seguido o no de dígitos hexadecimales.
- Alcance: la regla se aplica al dominio que la persona introduce (formulario, historial, entrada de la API tras la decodificación estándar de la ruta). No obliga a leer la URL cruda.
- Se rechaza también un `%` que aparezca tras el recorte de espacios.
- **Estado actual:** implementado en el módulo canónico V2 (T3): `ex%41mple.com` y `example%2Ecom` lanzan `hostname_percent_encoding`. El texto visible queda exportado como `HOSTNAME_PERCENT_ENCODING_MESSAGE_PROVISIONAL` en `hostname-policy.ts`. Admisión V2 y job store V2 lo aplican desde T4 (`POST` de análisis y `GET` de trabajo en admisión; reclamación del job store). Lectura (T5) y web (T6) lo aplican: la web muestra el texto provisional. `scan-policy` (V1) no cambia.
- **Coherencia con SQL (T4):** `ds_enqueue_public_audit` (migraciones 086 y 094) valida el hostname con un patrón que solo admite `[a-z0-9-]` y puntos, así que un `%` ya no puede registrarse aunque llegue sin pasar por la API; lo rechaza con `invalid_public_audit_admission`. La API lo rechaza antes con `hostname_percent_encoding`. **T4 no cambia el SQL ni añade migraciones.** Ese patrón no excluye sufijos reservados (`.test`, `.localhost`…); eso lo rechaza la API y no es objeto de T4.

## Criterios de aceptación

1. Admisión, lectura y web aceptan y canonicalizan igual las entradas válidas de la tabla de paridad.
2. Admisión, lectura y web rechazan igual las entradas inválidas de la tabla de paridad, con su código de capa.
3. Un barrido determinista (semilla fija, 4000 cadenas) produce el mismo resultado en ambas políticas.
4. Un `%` introducido por la persona produce `hostname_percent_encoding` en las tres capas, y ninguna capa devuelve un canónico para él (T3–T6).
5. Los hostnames ya guardados en el job store siguen aceptados por la lectura.
6. El bundle del navegador no arrastra `node:url` ni `node:net` (T6).

## Pruebas

- `core/src/hostname-policy-parity.spec.ts`: tabla de aceptación, tabla de rechazo, barrido determinista y las dos pruebas pendientes de `%`.
- `core/src/hostname-policy.spec.ts`: caso `%65xample.com` retirado de los válidos, porque daba por bueno decodificar `%`.
- T4 (hechas):
  - `api/src/public-audit-admission-v2/public-audit-v2-postgres-admission.ts`: la compuerta de canonicidad de la cola V2 usa `normalizePublicAuditHostname` (antes, el validador V1 de persistencia); mantiene el código `scan_hostname_not_canonical` de la capa de persistencia. `%` se rechaza ahí también, antes de llamar al SQL.
  - `api/src/public-audit-admission-v2/public-audit-v2-admission.service.spec.ts`: `%` → `hostname_percent_encoding` sin llamar a la cola (incluye `ex%41mple.org`, `example%2Eorg` y entrada con espacios); otros inválidos conservan `invalid_hostname`; hostnames válidos (`xn--bcher-kva.de`, `bücher.de`, mayúsculas con punto final) siguen aceptándose.
  - `api/src/public-audit-admission-v2/public-audit-v2-admission.postgres.spec.ts`: el servicio rechaza `%` antes de la base y `ds_enqueue_public_audit` rechaza el mismo valor (coherencia SQL).
  - `persistence/src/public-audit-job-store.spec.ts`: hostnames y URL objetivo ya guardados y válidos (`audit.example.org`, `xn--bcher-kva.de`, etiqueta de 63 caracteres) siguen reclamándose; un `%` en hostname o en la URL objetivo produce `public_audit_claim_response_invalid`.
- T5 (hechas):
  - `api/src/public-audit-read-v2/public-audit-v2-read.service.spec.ts`: `%` en historial (`ex%41mple.com`, `example%2Ecom`, `  example%2eorg  `, `%`) → `hostname_percent_encoding` sin leer almacenamiento; otros inválidos conservan `invalid_public_audit_v2_hostname`; un hostname IDN guardado en forma canónica (`xn--bcher-kva.de`) sigue leyéndose desde `bücher.de` (criterio 5).
  - `api/src/public-audit-read-v2/public-audit-v2-read-hostname.http.spec.ts`: prueba HTTP real del controlador con el servicio real: `%25` → 400 `hostname_percent_encoding`; `localhost` → 400 `invalid_public_audit_v2_hostname`; `bücher.de` codificado → 200 y lectura de `xn--bcher-kva.de` (criterio 5 por HTTP).
- T6 (hechas):
  - `web/src/public-audit-v2/public-audit-v2-admission-api.spec.ts`, `public-audit-v2-api.spec.ts`: `%` → `hostname_percent_encoding` sin petición; IDN válido (`bücher.de` → `xn--bcher-kva.de`) sigue aceptándose.
  - `web/src/public-audit-v2/public-audit-v2-admission-submit.spec.ts`: `hostname_percent_encoding` muestra el texto provisional.
  - `api/src/public-audit-read-v2/public-audit-v2-read-hostname.http.spec.ts`: `ex%41mple.com` en ruta lee `example.com` (decisión de decodificación estándar).
  - Bundle del navegador: sin `node:url` ni `node:net` (ver informe H5).
