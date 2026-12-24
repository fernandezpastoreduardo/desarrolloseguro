# Diagnóstico de verificación TLS en V2 (entrega 3b-1)

## Objetivo

Que el informe V2 pueda acreditar **por qué** falla la verificación del certificado TLS de un dominio, sin tocar el comportamiento de `/app/` (V1). Hoy la sonda `transport-v1` falla con un único código `tls_certificate_invalid` para caducado, autofirmado, emisor no fiable y nombre que no coincide, y cuando verifica bien devuelve `certificateValid: true, hostnameMatches: true` fijos. Así no hay forma de acreditar causas distintas.

## Decisiones del desarrollador

1. Los hallazgos de red son **hallazgos técnicos acreditados, sin precepto legal** (`classification: "technical"`, `legalBasisRefs: []`). Las infracciones legales se acreditan donde la prueba cubre sus elementos (cookies y consentimiento, E4).
2. Los fallos propios del análisis (timeout, presupuesto, abortos, IP privada, observador inválido) **nunca** son hallazgo.
3. Severidades: problemas de certificado = `grave` (tope de puntuación 50 cuando exista puntuación; hoy el informe sigue `incomplete`/`not_evaluable`).
4. Se amplía la sonda ahora, con la secuencia de cortes 3b-1a…3b-1e y **`/app/` intacta**.

## Hallazgos del corte

Cada causa se clasifica desde el error de verificación de Node (`authorizationError`) del socket TLS:

| Hallazgo (`findingCode`) | Códigos de verificación de Node | Severidad |
|---|---|---|
| `tls_certificate_expired` | `CERT_HAS_EXPIRED` | grave |
| `tls_certificate_self_signed` | `DEPTH_ZERO_SELF_SIGNED_CERT`, `SELF_SIGNED_CERT_IN_CHAIN` | grave |
| `tls_certificate_hostname_mismatch` | `ERR_TLS_CERT_ALTNAME_INVALID` | grave |
| `tls_certificate_not_verifiable` | resto: `CERT_NOT_YET_VALID`, `CERT_REVOKED`, `CERT_UNTRUSTED`, `UNABLE_TO_GET_ISSUER_CERT(_LOCALLY)`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE` | grave |

Las causas se acreditan solo si la comprobación tolerante llegó a completar el handshake y devolvió el código; si el handshake no se completa, es fallo propio o `tls_handshake_failed` y no hay hallazgo.

## Aislamiento de V1 (requisito principal)

Diseño aplicado en 3b-1b: el diagnóstico se activa **solo para el perfil heredado `transport-v1`**, que `/app/` ya no encola (los dominios pasaron a `domain-v1…v5`) y que V2 consume. La opción se decide en `transport-v1-observer-profile-options.ts`; una prueba exige `diagnoseCertificateFailure: false` en `domain-v1…v5`. No cambian el protocolo del ejecutor, el servidor del coordinador ni el IPC del broker.

Comprobado con Node real: un certificado autofirmado informa `DEPTH_ZERO_SELF_SIGNED_CERT` aunque además no coincida el nombre (gana el primer error de la cadena), y uno firmado por una CA de confianza con otro nombre informa `ERR_TLS_CERT_ALTNAME_INVALID`.

Reglas originales:

- No se cambia el perfil `transport-v1`, el código `tls_certificate_invalid` ni los textos de V1. El diagnóstico se pide con un campo opcional nuevo de la petición al ejecutor (precedente: `publicAuditAnalysisId`), ausente en todas las peticiones de V1.
- Sin el campo, la petición, la ejecución, la respuesta y la salida son idénticas bit a bit a las actuales (prueba de regresión en el protocolo, el coordinador, el ejecutor y el observador).
- Con el campo, la sonda hace un handshake adicional con `allowUntrustedCertificate` solo para leer el motivo del fallo (mismo broker, mismo presupuesto, sin reintentos) y devuelve un dato nuevo `certificateFailureReason` que solo consume V2.
- Ni `/app/`, ni la auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni los reportes V1 cambian.

## Cortes

1. **3b-1a** — esta especificación.
2. **3b-1b** — sonda: motivo del fallo de verificación, campo opcional de la petición, pruebas de regresión V1.
3. **3b-1c** — core: códigos de hallazgo, reglas causales registradas y texto publicado.
4. **3b-1d** — worker: derivación de hallazgos en el ensamblado, integración PostgreSQL.
5. **3b-1e** — `/app/v2/`: mostrar los hallazgos.

## Criterios de aceptación globales

1. Con un certificado caducado, autofirmado o con nombre distinto, el informe V2 contiene el hallazgo correspondiente con su evidencia, y con certificado válido no contiene ninguno.
2. Un timeout, aborto o fallo del broker nunca produce hallazgo.
3. Las pruebas existentes de V1 pasan sin modificar; hay una prueba nueva que demuestra que una petición sin el campo opcional da exactamente el mismo resultado.
4. Gate completo local, PostgreSQL, Sonar y CI en verde antes de cada merge; deploy solo con autorización.

## Implementación real (3b-1c/d)

- No hay campo nuevo: el hecho TLS amplía `certificate` a `valid|invalid|expired|self_signed|unknown`; `hostname_mismatch` se publica como `certificate: valid` + `hostnameMatch: mismatch`; `not_verifiable` como `invalid`.
- Regla causal `tls_certificate_failure_v1` valida el hallazgo en core; el agregado del worker publica hallazgo, grupo de hechos y `summaryCode: accredited_findings`; el ensamblador conserva `severityCaps` también con puntuación `not_evaluable`.

## Evidencia interna (TLS-E)

- El diagnóstico de certificado registra además un hecho interno (huella SHA-256 de la hoja, CN y SAN, emisor, validez, cadena por huella, almacén de confianza y código original), con retención de 90 días. Es solo para uso interno y no entra en ningún contrato publicado: ver `public-audit-tls-certificate-forensics-v1.md`.
- El handshake de diagnóstico usa ahora la misma opción `ca` que el estricto, para que la categoría y el almacén registrado describan la misma validación. Sin `httpsCa` configurada no cambia nada.
