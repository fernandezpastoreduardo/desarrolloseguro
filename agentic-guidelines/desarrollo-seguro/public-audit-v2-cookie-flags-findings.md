# Hallazgos técnicos de flags de cookies propias (V2, corte 3c)

Estado: especificación. Decisiones del desarrollador del 2026-12-23 (modales de hallazgos): (a) solo se evalúan cookies de la fase `before_consent`; (b) la lista de cookies se cuenta y muestra por nombre, una vez cada una; (c) el corte 3c-B (`HttpOnly` y `SameSite`) queda aplazado en [`wanna-bes.md`](../../wanna-bes.md). Sigue el patrón de [`public-audit-v2-security-header-findings.md`](public-audit-v2-security-header-findings.md) (corte 3b-2).

## Alcance

Cuando la medición de navegador antes de elegir (evidencia `cookie`, fase `before_consent`, checkpoint `initial`) observa una cookie propia sin un flag de seguridad, el informe V2 publica un **hallazgo técnico acreditado**, uno por flag. Sin precepto legal (`classification: "technical"`, `legalBasisRefs: []`), sin tope de nota, sin sanciones. No toca `/app/` ni la auditoría privada.

«Cookie propia» es la que el propio sitio instala en primera parte: la evidencia lleva `firstParty: true`, es decir, el dominio de la cookie es exactamente el del sitio auditado (criterio ya usado por la evidencia de navegador).

| Flag ausente | Código | Gravedad | Estado |
| --- | --- | --- | --- |
| `Secure` | `cookie_secure_flag_absent` | low (leve) | Corte 3c-A (implementado) |
| `HttpOnly` | `cookie_httponly_flag_absent` | low (leve) | Aplazado a `wanna-bes.md` (corte 3c-B; ver sección «Pendiente») |
| `SameSite` | `cookie_samesite_flag_absent` | low (leve) | Aplazado a `wanna-bes.md` (corte 3c-B) |

Regla causal: `cookie_flag_absent_v1`. Grupo causal por hallazgo, `factGroupRef` `cookie-flag-<findingId>`.

## Reglas

1. **Secure (corte A).** Hay hallazgo `cookie_secure_flag_absent` si existe al menos una evidencia `cookie` con `firstParty: true`, `secure: false`, fase `before_consent`, checkpoint `initial`. El hallazgo agrupa todas esas filas medidas: `evidenceRefs` incluye una referencia por fila, de modo que una misma cookie medida en las ramas rechazar y retirar aporta dos referencias (la evidencia interna no se recorta).
2. **Lista de cookies.** Las cookies afectadas se cuentan y listan **por nombre, una vez cada una**, ordenadas. Un nombre repetido en varias ramas cuenta una sola vez. El helper `listPublicAuditCookieFlagCookieNamesV1` (core) resuelve esa lista a partir de las filas publicadas y las referencias del hallazgo. Los nombres salen de la evidencia publicada (`name`); nunca se publican valores. La presentación visual de esa lista no está implementada: requiere diseño de interfaz y queda pendiente de decisión del desarrollador.
3. **Sin evidencia no hay hallazgo.** Observación de navegador no disponible, fallo propio del auditor y cookies de tercero (`firstParty: false`) no generan hallazgo. Los fallos propios nunca son hallazgo.
4. **Un solo hallazgo por flag**, con código y grupo causal propios. Gravedad leve, sin tope de nota y fuera de las dimensiones de puntuación (`outside_initial`, como las cabeceras).
5. **Validación causal.** `validatePublicAuditCausalGroupV1` recalcula el hallazgo desde los hechos medidos. Rechaza un hallazgo cuya lista de evidencias, gravedad, clasificación, certeza o fase no coincida, o cuyas filas publicadas no sean `cookie` con el mismo hostname y fase.
6. **Lectura de la fase.** Solo `before_consent`/`initial`: el hallazgo es de fase `before_consent` (un hallazgo tiene una única fase). Las cookies que aparecen tras el rechazo no se evalúan en este corte ni en el siguiente, por decisión del desarrollador (2026-12-23).

## Textos (español llano; detalle técnico fuera del texto principal)

Textos aprobados por el dictamen n.º 21 (ver lista [`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md), sección de flags de cookies).

- `cookie_secure_flag_absent`: título «Cookies del dominio analizado sin atributo Secure». Descripción: «Se han identificado cookies del dominio analizado que no incorporan el atributo Secure. En determinadas condiciones, el navegador podría enviarlas mediante conexiones HTTP sin cifrar.»
- Condiciones del texto (dictamen n.º 21, A.2): los atributos se verifican directamente; el dominio y el nombre de la cookie se identifican; nunca se publica su valor; el texto no afirma transmisión efectiva. Naturaleza técnica, gravedad leve, sin tope de nota, sin calificación jurídica ni cuantía sancionadora (fuente: RFC 6265, sección 4.1.2.5).
- Decidido por el abogado (dictamen n.º 21), sustituye la decisión previa del desarrollador: los textos provisionales anteriores quedan aprobados con esta redacción, sin pasar por la lista de textos pendientes.

## Criterios de aceptación (corte 3c-A)

- Core: evaluación del flag Secure sobre evidencia de primera parte antes de elegir; sin hallazgo con cookies seguras, de tercero, post-rechazo o sin medir; regla en el catálogo; copy en español; validación causal (válidos y manipulados).
- Worker: el agregado publica un hallazgo y grupo causal por flag ausente, con todas las cookies en `evidenceRefs`; sin cookies propias inseguras no publica ninguno; el informe de la fixture de referencia no cambia.
- Pruebas de módulo, de integración del agregado y del recorrido completo (`pnpm ci:verify postgres` si el patrón de 3b lo exige).

## Pendiente (corte 3c-B: HttpOnly y SameSite), aplazado

Aplazado por decisión del desarrollador (2026-12-23) en [`wanna-bes.md`](../../wanna-bes.md). Criterios vigentes: dictamen n.º 22, §7, que sustituye la regla anterior de cookies declaradas de sesión o técnicas (decidido por el abogado, sustituye a la decisión previa).

- **HttpOnly:** solo para cookie de sesión autenticada acreditada: hallazgo moderado, sin tope, técnico.
- **SameSite:** `Strict`, `Lax` o `None`+`Secure` sin hallazgo; `None` sin `Secure` se evalúa; ausente en sesión autenticada = informativo sin penalización.
- **Vocabulario:** solo en declaraciones atribuidas de la política; sin clasificar por palabra aislada; nunca por subcadena.
- **Emparejamiento:** nombre exacto, asociación inequívoca, dominio compatible, sin contradicciones; se conservan URL, fecha y fragmento.

**Bloqueo para retomarlo.** El lector actual de la política solo extrae las categorías de no exención; las declaraciones técnicas se ignoran por contrato (`public-audit-v2-cookie-policy-categories.ts`). Falta el lector por cookie con las reglas anteriores y sus pruebas.
