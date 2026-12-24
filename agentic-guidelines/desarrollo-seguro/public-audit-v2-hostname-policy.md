# Política única de hostname para el análisis público V2

## Estado

- **Especificación** (norma 6: antes del código). Fecha: 2026-12-24.
- **Implementación:** T1 (pruebas de paridad en `core`) y T3 (módulo canónico V2 en `core/src/hostname-policy.ts`, con la regla de `%`) están hechas. T4 (migración de admisión y job store), T5 (lectura) y T6 (wrappers web) **no** están hechas: los llamadores siguen en sus implementaciones anteriores.
- **Regla de `%` (sección 4): cumplida en el módulo canónico V2** (`normalizePublicAuditHostname` lanza `hostname_percent_encoding`). **No cumplida todavía en las capas:** admisión, lectura y web siguen con sus propios caminos hasta T4–T6. `scan-policy.normalizeHostname` (V1) no cambia y sigue decodificando `%`. Las pruebas de `core/src/hostname-policy-parity.spec.ts` verifican la regla sobre el módulo canónico.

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
- Se rechaza también un `%` que aparezca tras el recorte de espacios.
- **Estado actual:** implementado en el módulo canónico V2 (T3): `ex%41mple.com` y `example%2Ecom` lanzan `hostname_percent_encoding`. El texto visible queda exportado como `HOSTNAME_PERCENT_ENCODING_MESSAGE_PROVISIONAL` en `hostname-policy.ts`. Admisión, lectura y web aún no lo aplican: se verifica en T4 y T5. `scan-policy` (V1) no cambia.

## Criterios de aceptación

1. Admisión, lectura y web aceptan y canonicalizan igual las entradas válidas de la tabla de paridad.
2. Admisión, lectura y web rechazan igual las entradas inválidas de la tabla de paridad, con su código de capa.
3. Un barrido determinista (semilla fija, 4000 cadenas) produce el mismo resultado en ambas políticas.
4. Un `%` produce `hostname_percent_encoding` en las tres capas, y ninguna capa devuelve un canónico para él (**pendiente hasta T3–T5**).
5. Los hostnames ya guardados en el job store siguen aceptados por la lectura.
6. El bundle del navegador no arrastra `node:url` ni `node:net` (T6).

## Pruebas

- `core/src/hostname-policy-parity.spec.ts`: tabla de aceptación, tabla de rechazo, barrido determinista y las dos pruebas pendientes de `%`.
- `core/src/hostname-policy.spec.ts`: caso `%65xample.com` retirado de los válidos, porque daba por bueno decodificar `%`.
- Pendiente en T4–T6: pruebas de admisión (400 con `invalid_hostname`, aceptación con entrada válida), job store, lectura de historial e informe (400 con `invalid_public_audit_v2_hostname`) y wrappers web.
