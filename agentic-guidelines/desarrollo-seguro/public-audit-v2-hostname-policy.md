# Política única de hostname para el análisis público V2

## Estado

- **Especificación** (norma 6: antes del código). Fecha: 2026-12-24; ampliada en H6 (nombres y sufijos reservados, código `hostname_reserved_suffix`).
- **Implementación:** T1 (pruebas de paridad en `core`), T3 (módulo canónico V2 en `core/src/hostname-policy.ts`, con la regla de `%`), T4 (admisión V2 y job store V2, que usan `normalizePublicAuditHostname`), T5 (lectura V2 de historial, que usa el mismo módulo), T6 (wrappers web, `public-audit-v2-hostname-input.ts`) y H6 (sufijos reservados en el módulo canónico, admisión, lectura, web y `ds_enqueue_public_audit` en la migración 097) están hechas.
- **Regla de `%` (sección 4): aprobada por el abogado (2026-12-24).** Se aplica en el módulo canónico V2, en admisión V2, en el job store V2, en la lectura V2 de historial y en los wrappers web. `scan-policy.normalizeHostname` (V1) no cambia y sigue decodificando `%`.
- **Lectura de informe (`GET reports/:reportId`):** no recibe hostname; no hay entrada de dominio que validar, así que la regla de `%` y la de sufijos reservados no le aplican.
- **Decodificación de ruta HTTP (decisión del desarrollador, 2026-12-24):** se acepta la decodificación estándar de la ruta HTTP que hace el framework. La regla del «%» aplica al dominio que la persona introduce, no a la codificación de la ruta, y no se lee la URL cruda en el controlador. Por tanto `GET …/domains/ex%41mple.com/history` lee `example.com` (prueba en `api/src/public-audit-read-v2/public-audit-v2-read-hostname.http.spec.ts`). Una secuencia `%` malformada (`ex%zz`) la responde Express con su propio mensaje «Failed to decode param», que no es un código de contrato; no se cambia.

## Alcance

Validación y canonicalización del dominio que una persona introduce para pedir un análisis V2 y del dominio que se lee de un trabajo o de un informe V2. Cubre admisión (`/api/desarrollo-seguro/v1/public-audit-v2/`), persistencia del job store V2, la cola `ds_enqueue_public_audit` y lectura de historial e informe. No cubre:

- `normalizeHostname` de `scan-policy.ts`: pertenece a V1 y a la compatibilidad; se retira con V1 (diferido). Mantiene `invalid_hostname` para los sufijos reservados.
- `normalizeOwnershipHostname`, la normalización de trackers, la base de conocimiento, `normalizePublicHostname` de `scan-target-url.ts` y `normalizeHostname` de `privacy-observation-matching.ts`. Tienen propósito propio (pertenencia, matching, búsqueda o URL objetivo) y no son admisión.
- Los hostnames que `provider-discovery` acepta con sufijos privados (`.lan`, `.home`, `.corp`, `.intranet`, `.private`): política de discovery. Las listas de sufijos de `first-entry-policy-access`, `provider-discovery-input-policy`, `public-policy-https-fetcher`, `public-policy-link-extractor`, `worker/public-audit-v2-cookie-policy-url-guard` y las migraciones 045/050/051 son listas propias de otros flujos y no cambian en H6.

## Entrada

1. Debe ser una cadena. Cualquier otro tipo se rechaza.
2. Se recortan espacios al inicio y al final.
3. Un punto final se quita una sola vez. Un segundo punto final o un dominio vacío se rechaza.
4. Se rechaza cualquier espacio interior y los caracteres `/ : ? # @ \`. Con ello se excluyen esquemas, rutas, puertos, consultas, fragmentos y credenciales.
5. **Regla de `%` (sección 4):** se rechaza antes de cualquier decodificación.
6. **Nombres y sufijos reservados (sección 5):** se rechazan después de canonicalizar, con `hostname_reserved_suffix`.

## Canónico

- Forma ASCII en minúsculas (IDNA, `xn--` para etiquetas Unicode). Ejemplos: `  WWW.Example.COM.  ` → `www.example.com`; `bücher.de` → `xn--bcher-kva.de`.
- Longitud total ≤ 253; cada etiqueta de 1 a 63 caracteres con `[a-z0-9]` en los extremos y `[a-z0-9-]` dentro.
- Se rechazan: IPv4 y formas numéricas ambiguas (`127.1`, `0x7f.1`, `2130706433`), IPv6, nombres sin punto (con `localhost` como excepción, ver sección 5), y los nombres o sufijos reservados de la sección 5.
- Canonicalizar es idempotente: `canónico(canónico(x)) = canónico(x)`.

Los dos mecanismos actuales (`domainToASCII` en admisión y el parser WHATWG `URL` en lectura) dan el mismo resultado en Node 26.13.1, medido en T1. La paridad depende de la versión de runtime: si cambia la versión de Node de la imagen, hay que volver a ejecutar las pruebas de paridad. El módulo único (T3) debe usar un solo mecanismo.

## Errores por capa

El código de error es contrato de API y se conserva por capa:

| Capa | Código para entrada inválida | Código para `%` | Código para nombre o sufijo reservado |
|---|---|---|---|
| Admisión V2 | `invalid_hostname` | `hostname_percent_encoding` | `hostname_reserved_suffix` |
| Lectura V2 | `invalid_public_audit_v2_hostname` | `hostname_percent_encoding` | `hostname_reserved_suffix` |
| Web V2 | `invalid_input` | `hostname_percent_encoding` | `hostname_reserved_suffix` |
| Cola (`ds_enqueue_public_audit`) | `invalid_public_audit_admission` | (la compuerta TS responde `scan_hostname_not_canonical`) | `hostname_reserved_suffix` (SQL) |

Los códigos nuevos (`hostname_percent_encoding`, `hostname_reserved_suffix`) se propagan tal cual por las capas que el encargo indica. La compuerta TS de la cola (`PostgresPublicAuditV2RequestQueue`) mantiene `scan_hostname_not_canonical` para ambos casos, como ya hacía con `%` en T4; la API valida antes y responde el código propio, y el SQL lo repite como segunda barrera. Los códigos actuales no cambian, salvo que un nombre reservado (antes `invalid_hostname` o `invalid_public_audit_v2_hostname`) responde ahora su código propio.

## Regla de `%` — aprobada por el abogado

- Un `%` en el dominio introducido se **rechaza** con el código `hostname_percent_encoding`. No se decodifica en silencio, ni en admisión ni en lectura.
- Texto visible aprobado por el abogado (constante `HOSTNAME_PERCENT_ENCODING_MESSAGE` en `hostname-policy.ts`): «Dominio no válido: no se admiten caracteres codificados con «%».»
- Esto incluye `%41` (`ex%41mple.com`), `%2E` (`example%2Ecom`) y cualquier otro `%` seguido o no de dígitos hexadecimales.
- **Alcance: la regla se aplica al nombre de host, no a una URL completa.** Se aplica al dominio que la persona introduce (formulario, historial, entrada de la API tras la decodificación estándar de la ruta). No obliga a leer la URL cruda.
- **URLs que admite el flujo V2:** la única entrada de URL es `targetUrl` de `POST …/analysis-requests`. Esa URL debe tener ruta raíz (`/`) y su host debe coincidir con el dominio de la ruta. Por tanto una ruta con `%20` (`https://example.org/%20`) se rechaza con `invalid_public_audit_v2_request` por la regla de ruta, no por la del host (prueba en `api/src/public-audit-admission-v2/public-audit-v2-admission.service.spec.ts`). Ningún flujo V2 acepta una URL completa con `%` en el host ni en la ruta.
- Se rechaza también un `%` que aparezca tras el recorte de espacios.
- **Estado actual:** implementado en el módulo canónico V2 (T3): `ex%41mple.com` y `example%2Ecom` lanzan `hostname_percent_encoding`. Admisión V2 y job store V2 lo aplican desde T4; lectura (T5) y web (T6) lo aplican y la web muestra el texto aprobado. `scan-policy` (V1) no cambia.
- **Coherencia con SQL:** `ds_enqueue_public_audit` admite solo `[a-z0-9-]` y puntos, así que un `%` no puede registrarse aunque llegue sin pasar por la API; lo rechaza con `invalid_public_audit_admission`. La API lo rechaza antes con `hostname_percent_encoding`. T4 no cambió el SQL para `%`.

## Nombres y sufijos reservados — H6 (PROVISIONAL, pendiente del abogado)

> **PROVISIONAL: pendiente del abogado.** El texto visible y la lista de sufijos siguen pendientes del dictamen del abogado. La lista es cerrada: cambiarla exige revisar esta sección, `core/src/hostname-policy.ts` (`RESERVED_NAME`, `RESERVED_SUFFIXES`) y la migración que repite la lista en SQL.

**Lista cerrada** (un nombre es rechazado si es exactamente el nombre o termina en el sufijo, en límite de etiqueta, tras canonicalizar):

| Nombre o sufijo | Base | Por qué está |
|---|---|---|
| `localhost` (nombre único) | RFC 6761 §6.3 | Nombre de loopback reservado. Rechazado también con `.` final (`LOCALHOST.` → `localhost`). |
| `.localhost` | RFC 2606 §2; RFC 6761 §6.3 | Reservado para loopback. |
| `.test` | RFC 2606 §2; RFC 6761 §6.2 | Reservado para pruebas. |
| `.invalid` | RFC 2606 §2; RFC 6761 §6.4 | Reservado para nombres inválidos a propósito. |
| `.example` | RFC 2606 §2 | Reservado para ejemplos. |
| `.local` | RFC 6762 §3 | Nombres de enlace local de mDNS, fuera del DNS global: un análisis público no puede alcanzarlos ni son públicos. |
| `.internal` | Ninguna RFC de 2606/6761 | **Regla existente**: la API ya lo rechazaba antes de H6. Se conserva para no perder la regla. Su fundamento es la reserva de uso privado de ICANN; **no verificado en esta sesión** (sin acceso externo). |
| `.home.arpa` | RFC 8375 | **Regla existente** (red doméstica). Se conserva. |
| `.onion` | RFC 7686 | **Regla existente** (servicios Tor, fuera del DNS). Se conserva. |
| `.lan`, `.home`, `.corp`, `.intranet`, `.localdomain` | Ninguna RFC | **Ampliación H-1 (decisión del desarrollador, 2026-12-24).** Sufijos de red privada usados en redes internas: un análisis público no puede alcanzarlos desde el DNS global. **Amplía el dictamen 29**, que no los incluía; **pendiente de anotación del abogado**. No están reservados por RFC: la base es la decisión del desarrollador. Se aplican en V2 (`hostname-policy.ts`), en V1 (`scan-policy.ts`, que responde `invalid_hostname`) y en la migración 104 (`ds_enqueue_public_audit`). |

**Por qué `.arpa` no se reserva:** `.arpa` completo rechazaría todo el DNS inverso (`in-addr.arpa`, `ip6.arpa`), que no es un uso de análisis web. Solo `home.arpa` (RFC 8375, ya listado) queda reservado.

**Decisiones de H6:**

- **`example.com`, `example.net` y `example.org` NO se rechazan.** RFC 2606 §3 los reserva como nombres de documentación, pero no son sufijos reservados y son dominios reales que se usan en pruebas. Entrar en la lista es una decisión del desarrollador.
- **Etiquetas parecidas no son sufijos reservados:** `local.example.com`, `testsite.com`, `notlocalhost.com`, `invalid-site.org` se aceptan. Tampoco lo son las palabras `lan`, `home`, `corp`, `intranet` o `localdomain` cuando son etiqueta intermedia o parte de otro nombre (`home.example.com`, `intranet.example.com`, `mylan.com`, `localdomain.com`): solo el sufijo exacto tras un límite de etiqueta.
- **Ampliación H-1 (2026-12-24):** el desarrollador decidió añadir `.lan .home .corp .intranet .localdomain`. **Esto amplía el dictamen 29** («mínimo» de la lista), que no los contemplaba. Queda **pendiente de anotación del abogado**. Según la norma 32, si el abogado dictamina otra cosa, prevalece su criterio y se registra aquí como «decidido por el abogado, sustituye a la decisión previa».
- **Lista SQL:** la migración vigente es la **104** (repite la definición de `ds_enqueue_public_audit` de la 097 con la lista ampliada, sin cambios en el resto). `core/src/hostname-policy-sql-parity.spec.ts` compara la regex SQL con `RESERVED_NAME` y `RESERVED_SUFFIXES`.
- **Textos de error:** `HOSTNAME_RESERVED_SUFFIX_MESSAGE` usa el texto literal del dictamen 34 (ver arriba). El texto del dictamen 29 queda retirado.
- **Código:** `hostname_reserved_suffix` (módulo canónico, admisión, lectura, web). En SQL, `ds_enqueue_public_audit` lo lanza con la migración 097 (`CREATE OR REPLACE`, repetible: se aplicó dos veces sin error en PostgreSQL 19 de prueba). Un nombre reservado de un solo nivel (`localhost`) pasa a este código; antes respondía `invalid_hostname`. Los demás nombres sin punto siguen en `invalid_hostname`.
- **Texto visible** (aprobado por el abogado, dictamen 34, 2026-12-24; sustituye al del dictamen 29): «Este nombre pertenece a un espacio reservado, especial o destinado a redes internas y no puede utilizarse para una auditoría pública.». Constante `HOSTNAME_RESERVED_SUFFIX_MESSAGE`. En V1 la respuesta sigue siendo el código `invalid_hostname`, sin texto visible.
- **Dictamen 34, B1 (2026-12-24, texto literal en [`legal-dictamen-34.md`](legal-dictamen-34.md)):** la lista mínima es `localhost`, `.localhost`, `.test`, `.example`, `.invalid`, `.local`, `home.arpa` (también exacto) y `.home.arpa`. `.lan`, `.home`, `.corp`, `.intranet` y `.localdomain` se rechazan como política de auditoría pública, **sin presentarlos como dominios reservados por una norma**. `.internal` y `.onion` se conservan como reglas existentes; el dictamen no los menciona y no se han retirado.
- **Prevalencia:** el dictamen 34 prevalece sobre la ampliación H-1 del desarrollador (norma 32). Los sufijos de red interna quedan como decisión de política aprobada por el abogado en el dictamen, no como norma.
- **Hostnames ya guardados con sufijo reservado (histórico):**
  - La API ya rechazaba estos sufijos antes de H6 (`invalid_hostname`). Solo podían existir filas si entraron por SQL directo, porque `ds_enqueue_public_audit` antes filtraba solo el patrón de caracteres.
  - El job store (`parseHostnameResponse`) **no** devuelve un trabajo con sufijo reservado: sigue respondiendo `public_audit_claim_response_invalid`, como antes de H6. Es el mismo comportamiento que tenía, con el mismo código.
  - La lectura de historial responde 400 con `hostname_reserved_suffix` en lugar de `invalid_public_audit_v2_hostname`: mismo estado, código más preciso. No se leen datos de esos hostnames antes ni después.
  - Si el desarrollador quiere saber si hay filas así en una base real: `SELECT hostname FROM public.ds_domains WHERE hostname ~* '(^|\.)(localhost|local|internal|test|invalid|example|onion|home\.arpa)$'` y lo mismo sobre `ds_public_audit_jobs`. **No se ejecutó contra ninguna base real** en H6.
- **Tests de fixtures que usan sufijos reservados:** `worker/src/public-audit-v2-accessibility-confirmation-fixtures.ts` (`example.test`) y `worker/src/public-audit-v2-consent-stage-observation-fixtures.ts` (`www.ejemplo-consentimiento.test`) no pasan por la política canónica; no cambian. Los e2e de V2 usan `*.example.org`, que no es sufijo reservado. `home-scan-form.spec.ts` usa `tienda.example` y `tu-web.example` en el formulario V1, que no usa esta política.

## Criterios de aceptación

1. Admisión, lectura y web aceptan y canonicalizan igual las entradas válidas de la tabla de paridad.
2. Admisión, lectura y web rechazan igual las entradas inválidas de la tabla de paridad, con su código de capa.
3. Un barrido determinista (semilla fija, 4000 cadenas) produce el mismo resultado en ambas políticas.
4. Un `%` introducido por la persona produce `hostname_percent_encoding` en las tres capas, y ninguna capa devuelve un canónico para él (T3–T6).
5. Los hostnames ya guardados en el job store siguen aceptados por la lectura.
6. El bundle del navegador no arrastra `node:url` ni `node:net` (T6).
7. Un nombre o sufijo reservado produce `hostname_reserved_suffix` en admisión, lectura, web y SQL, y ninguna capa lo acepta (H6).
8. Una etiqueta parecida a un sufijo reservado se acepta (H6).

## Pruebas

- `core/src/hostname-policy-parity.spec.ts`: tabla de aceptación, tabla de rechazo, barrido determinista, `%` (`ex%41mple.com`, `example%2Ecom`) y nombres reservados (H6): V2 da `hostname_reserved_suffix`; V1 sigue en `invalid_hostname`.
- `core/src/hostname-policy.spec.ts`: caso `%65xample.com` retirado de los válidos; nombres reservados (H6) con `hostname_reserved_suffix` y etiquetas parecidas aceptadas.
- T4 (hechas):
  - `api/src/public-audit-admission-v2/public-audit-v2-postgres-admission.ts`: la compuerta de canonicidad de la cola V2 usa `normalizePublicAuditHostname`; mantiene `scan_hostname_not_canonical`. `%` se rechaza ahí también, antes de llamar al SQL.
  - `api/src/public-audit-admission-v2/public-audit-v2-admission.service.spec.ts`: `%` → `hostname_percent_encoding` sin llamar a la cola; otros inválidos conservan `invalid_hostname`; hostnames válidos siguen aceptándose. H6: nombres reservados → `hostname_reserved_suffix` sin llamar a la cola; `%20` en la ruta de `targetUrl` → `invalid_public_audit_v2_request`.
  - `api/src/public-audit-admission-v2/public-audit-v2-admission.postgres.spec.ts`: el servicio rechaza `%` antes de la base y `ds_enqueue_public_audit` rechaza el mismo valor. H6: el servicio y el SQL rechazan `printer.local` y `x.test` con `hostname_reserved_suffix`.
  - `persistence/src/public-audit-job-store.spec.ts`: hostnames válidos guardados siguen reclamándose; `%` o nombre reservado en hostname o URL objetivo guardados → `public_audit_claim_response_invalid` (H6 añade `printer.local` y `x.test`).
  - `persistence/src/run-migrations.spec.ts`: la última migración registrada es la 097.
- T5 (hechas):
  - `api/src/public-audit-read-v2/public-audit-v2-read.service.spec.ts`: `%` en historial → `hostname_percent_encoding` sin leer almacenamiento; otros inválidos conservan `invalid_public_audit_v2_hostname`; IDN guardado en forma canónica sigue leyéndose. H6: nombres reservados → `hostname_reserved_suffix` sin leer almacenamiento.
  - `api/src/public-audit-read-v2/public-audit-v2-read-hostname.http.spec.ts`: prueba HTTP real: `%25` → 400 `hostname_percent_encoding`; `127.0.0.1` → 400 `invalid_public_audit_v2_hostname`; `bücher.de` codificado → 200; H6: `x.test` → 400 `hostname_reserved_suffix`.
- T6 (hechas):
  - `web/src/public-audit-v2/public-audit-v2-admission-api.spec.ts`, `public-audit-v2-api.spec.ts`: `%` → `hostname_percent_encoding` sin petición; IDN válido sigue aceptándose. H6: nombres reservados → `hostname_reserved_suffix` sin petición.
  - `web/src/public-audit-v2/public-audit-v2-admission-submit.spec.ts`: `hostname_percent_encoding` muestra el texto aprobado; `hostname_reserved_suffix` muestra el texto provisional.
  - `api/src/public-audit-read-v2/public-audit-v2-read-hostname.http.spec.ts`: `ex%41mple.com` en ruta lee `example.com` (decisión de decodificación estándar).
  - Bundle del navegador: sin `node:url` ni `node:net` (ver informe H5).
