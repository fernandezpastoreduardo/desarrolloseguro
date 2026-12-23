# Hallazgos técnicos de flags de cookies propias (V2, corte 3c)

Estado: especificación. Decisiones del desarrollador del 2026-12-23 (modales de hallazgos). Sigue el patrón de [`public-audit-v2-security-header-findings.md`](public-audit-v2-security-header-findings.md) (corte 3b-2).

## Alcance

Cuando la medición de navegador antes de elegir (evidencia `cookie`, fase `before_consent`, checkpoint `initial`) observa una cookie propia sin un flag de seguridad, el informe V2 publica un **hallazgo técnico acreditado**, uno por flag. Sin precepto legal (`classification: "technical"`, `legalBasisRefs: []`), sin tope de nota, sin sanciones. No toca `/app/` ni la auditoría privada.

«Cookie propia» es la que el propio sitio instala en primera parte: la evidencia lleva `firstParty: true`, es decir, el dominio de la cookie es exactamente el del sitio auditado (criterio ya usado por la evidencia de navegador).

| Flag ausente | Código | Gravedad | Estado |
| --- | --- | --- | --- |
| `Secure` | `cookie_secure_flag_absent` | low (leve) | Corte 3c-A (implementado) |
| `HttpOnly` | `cookie_httponly_flag_absent` | low (leve) | Corte 3c-B (pendiente, bloqueado; ver sección «Pendiente») |
| `SameSite` | `cookie_samesite_flag_absent` | low (leve) | Corte 3c-B (pendiente, bloqueado) |

Regla causal: `cookie_flag_absent_v1`. Grupo causal por hallazgo, `factGroupRef` `cookie-flag-<findingId>`.

## Reglas

1. **Secure (corte A).** Hay hallazgo `cookie_secure_flag_absent` si existe al menos una evidencia `cookie` con `firstParty: true`, `secure: false`, fase `before_consent`, checkpoint `initial`. El hallazgo agrupa todas esas cookies: `evidenceRefs` incluye una referencia por cada una, sin repetir.
2. **Lista de cookies.** El detalle del hallazgo debe listar los nombres de las cookies afectadas. Los nombres salen de la evidencia publicada (`name`); nunca se publican valores. La presentación de esa lista en la interfaz no forma parte del corte 3c-A.
3. **Sin evidencia no hay hallazgo.** Observación de navegador no disponible, fallo propio del auditor y cookies de tercero (`firstParty: false`) no generan hallazgo. Los fallos propios nunca son hallazgo.
4. **Un solo hallazgo por flag**, con código y grupo causal propios. Gravedad leve, sin tope de nota y fuera de las dimensiones de puntuación (`outside_initial`, como las cabeceras).
5. **Validación causal.** `validatePublicAuditCausalGroupV1` recalcula el hallazgo desde los hechos medidos. Rechaza un hallazgo cuya lista de evidencias, gravedad, clasificación, certeza o fase no coincida, o cuyas filas publicadas no sean `cookie` con el mismo hostname y fase.
6. **Lectura de la fase.** Solo `before_consent`/`initial`: el hallazgo es de fase `before_consent` (un hallazgo tiene una única fase). Las cookies que aparecen tras el rechazo no se evalúan en este corte.

## Textos (español llano; detalle técnico fuera del texto principal)

Títulos y descripciones provisionales: no bloquean el corte. Se registran en [`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md).

- `cookie_secure_flag_absent`: título provisional «Falta el atributo Secure en cookies propias». Descripción provisional: «Algunas cookies instaladas por el propio sitio no llevan el atributo Secure, así que el navegador puede enviarlas también por conexiones sin cifrar.»

## Criterios de aceptación (corte 3c-A)

- Core: evaluación del flag Secure sobre evidencia de primera parte antes de elegir; sin hallazgo con cookies seguras, de tercero, post-rechazo o sin medir; regla en el catálogo; copy en español; validación causal (válidos y manipulados).
- Worker: el agregado publica un hallazgo y grupo causal por flag ausente, con todas las cookies en `evidenceRefs`; sin cookies propias inseguras no publica ninguno; el informe de la fixture de referencia no cambia.
- Pruebas de módulo, de integración del agregado y del recorrido completo (`pnpm ci:verify postgres` si el patrón de 3b lo exige).

## Pendiente (corte 3c-B: HttpOnly y SameSite)

Decisión del desarrollador: `HttpOnly` y `SameSite` solo se evalúan en cookies que la política de cookies o de privacidad del sitio declare como de sesión o técnicas. Las no declaradas quedan como evidencia sin hallazgo. Si la política no está disponible o no identifica la cookie, no hay hallazgo.

**Bloqueo.** El lector actual de la política de cookies solo extrae las categorías de no exención (`analytics`, `advertising`, `tracking`, `heatmap`, `social`); las declaraciones técnicas, funcionales o necesarias se ignoran por contrato (`public-audit-v2-cookie-policy-categories.ts`). No existe todavía un contrato para identificar una cookie como de sesión o técnica. Antes de implementar 3c-B hace falta decidir: qué términos de la política cuentan como «sesión» o «técnica» y cómo se empareja el nombre exacto de la cookie con esa declaración. Pregunta pendiente al desarrollador.
