# Verificación de hechos del sandbox en el proceso de confianza (transport-v1)

Estado: **especificación pendiente de decisión de arquitectura** (tarea T1b, hallazgo T-1 de `lote2/informes/dotese-sec.md`). El tope TLS de la norma dictamen 24 **sigue sin activarse**; esta especificación no lo activa ni cambia sus condiciones.

## 1. Problema

El proceso de confianza (worker principal, que consume `ScanExecutorResult`) acepta como hechos TLS y HSTS lo que devuelve el sandbox (ejecutor hijo → broker → observador), validando solo la **forma** (`parseTransportV1HstsPolicyWire`, `validateProbeResult`, `requestOperation`, `parseTransportV1ExecutorResponse`). No hay procedencia ni firma, y el índice `probes[4]` fija qué sonda aporta HSTS.

Reproducción (rojo, `apps/desarrollo-seguro/worker/src/transport-v1-untrusted-facts.spec.ts`, log en `lote2/rojo/T1b.log`): una respuesta bien formada con `transportHsts` activo se publica tal cual. Falla en la línea 51 con `expected { state: 'active', … } to be undefined`.

Efecto hoy: nulo en la puntuación porque el tope no se aplica, pero los hechos ya se persisten en `transportHsts` y los hallazgos de certificado (`tls_certificate_*`, grave) se derivan de datos del sandbox. Cuando se cumplan las condiciones pendientes del tope, el hecho forjado pasaría a ser un hallazgo sobre un tercero.

## 2. Inventario de hechos afectados

| Origen en el sandbox | Dónde entra en el proceso de confianza | Uso |
|---|---|---|
| `tls` evidence: `protocol`, `certificateValid`, `hostnameMatches`, `tls10…13Accepted`, `tls1xProbeError` | `parseTransportV1ExecutorResponse` → `checks` DS-TLS-01/02 | Puntúa |
| `tls` `certificateFailureReason` (diagnóstico 3b-1) | evidencia de `tls` | Deriva hallazgos `tls_certificate_*` (grave) |
| `headers` `hstsPolicy` | `transportHsts` (solo `transport-v1`) | Persistido; tope futuro |
| `headers` evidence (`hsts`, cabeceras de seguridad, `responseTimeMs`…) | checks DS-HDR-01, DS-HTTP-01, DS-QUAL-02, DS-PRIV-06 | Puntúa |
| `tls` `certificateForensics` (rama D2b, sin integrar) | `tlsCertificateForensics` | Persistido en registro de certificados |

## 3. Requisitos

- **R1. Procedencia propia.** Todo hecho TLS o HSTS que puntúe o se persista debe estar confirmado por una observación del proceso de confianza, o por una segunda observación propia comparada con la del sandbox.
- **R2. El sandbox no publica directamente.** Sus afirmaciones son entrada de una comparación. Un valor que no coincide con la observación propia no se publica.
- **R3. Fallo cerrado y no silencioso.** Discrepancia, observación propia fallida o ausente → el hecho queda `unknown` con código seguro `verification_mismatch` / `verification_unavailable`. Nunca se convierte en hallazgo (regla 2 del diagnóstico 3b-1: fallos propios no son hallazgo). Sin valores por defecto que oculten el error.
- **R4. Campos verificados, no reenviados.** Lo que se persiste (fingerprint SHA-256, `chainSha256`, versión TLS, política HSTS) sale de la observación propia, no del payload del sandbox.
- **R5. Guardas SSRF reutilizadas.** La conexión propia del proceso de confianza usa `createEgressDestinationAuthorizer`, `createEgressAuthorizedLookup` (DNS fijado) y la política de destinos existente. Solo el hostname del trabajo; sin seguir redirecciones en la verificación; sin conservar cuerpos; presupuesto de peticiones y bytes contado en las métricas del trabajo (`MAX_TRANSPORT_REQUESTS_PER_SCAN`).
- **R6. Sin ampliar permisos ni redes del sandbox.** Ningún cambio en `env` del hijo, `cwd`, `stdio`, ni en el socket del broker. Conexiones reales solo a destinos públicos autorizados; en pruebas, loopback o redes efímeras.
- **R7. Tope TLS intacto.** `evaluatePublicAuditTlsTechnicalCapV1` no cambia. Sus `unmetConditions` siguen siendo `other_host_not_correct`, `not_secondary_path_only` y `navigation_certificate_not_valid` tras el cambio (prueba de regresión).
- **R8. Sin proceso de confianza expuesto.** La verificación no escucha ningún socket nuevo.

## 4. Opciones de arquitectura (decisión pendiente)

**A. Observación propia del proceso de confianza (recomendada).** El worker principal abre su propio handshake TLS fijado (DNS pinned, destino autorizado) y lee la cabecera HSTS de su propia respuesta HTTPS. Compara con las afirmaciones del sandbox y publica solo lo confirmado.
- Pros: cumple R1 y R4 con un único observador de confianza; no depende de la integridad del sandbox.
- Contras: el proceso de confianza gana **capacidad de salida de red** que hoy no tiene (no verificado en `compose.production.yaml` ni en la configuración de firewall). Requiere aprobación del desarrollador (norma de no ampliar redes) y revisión de `configure-development-security-egress-firewall.sh` para la UID del worker.

**B. Segundo observador aislado independiente.** Un proceso adicional con su propio socket de broker produce una segunda observación; el proceso de confianza compara.
- Pros: no amplía la red del proceso de confianza.
- Contras: sigue siendo código de sandbox. Dos observadores comprometidos pueden coincidir en la mentira. No cumple "obtiene el certificado por su cuenta". Solo reduce el riesgo de un único fallo.

**C. Firma de la evidencia.** El observador firma con una clave.
- Contras: la clave debe estar en el observador, así que un observador comprometido firma lo que quiera. Aporta integridad en tránsito, no procedencia frente a compromiso. Insuficiente por sí sola.

**D. Sin verificación, hechos fuera de puntuación.** Hasta implementar A, TLS y HSTS del sandbox no puntúan y no se persisten (`unknown`).
- Contras: pérdida de DS-TLS-01/02, DS-HDR-01 (HSTS) y de `transportHsts` en los informes. Es una decisión de producto; no la tomo aquí.

**Recomendación:** A, por fases (primero TLS, después HSTS). Mientras no se apruebe la salida de red del proceso de confianza, aplicar D para que nada del sandbox puntúe sin verificación. Ambas decisiones son del desarrollador.

## 5. Composición con la rama `nodo/D2b` (sin integrar; no modificada)

D2b añade `certificateForensics` en la sonda `tls` (broker, IPC, protocolo, `TransportV1ProbeResult`) y `tlsCertificateForensics` en el resultado del ejecutor, descartando en silencio los registros mal formados (D-3). Reglas para componerla con esta verificación:

1. El registro TLS-E es una afirmación más del sandbox. Se acepta solo si `leaf.sha256` y `chainSha256` coinciden con los de la observación propia (R1, R2).
2. Lo que se persiste (`commonName`, SAN, emisor, fechas) se toma de la observación propia cuando exista. El `jobId` lo asigna el proceso de confianza, como ya hace D2b.
3. Discrepancia o registro inválido: no se persiste y se registra un código seguro. Con esto se corrige D-3 para este canal. El contenido del registro nunca se escribe en logs.
4. Conflicto de integración: T1b y D2b modifican las mismas funciones de validación (`validateProbeResult`, `requestOperation`, `parseExecutorResult`). Integrar T1b antes que D2b, o rebasar D2b sobre el resultado de T1b. No se toca `nodo/D2b` desde esta tarea.
5. La retención de 90 días (D-1) necesita dictamen legal; esta especificación no la decide.

## 6. Descomposición propuesta (norma 17)

Demasiado amplio para una sola tarea: "nada del sandbox puntúa" cubre DNS, HTTP, cabeceras, políticas públicas y TLS. Orden propuesto:

1. **T1b-a:** verificación TLS (protocolo, cadena y fingerprints) en el proceso de confianza, con la opción elegida.
2. **T1b-b:** verificación HSTS con la misma sonda.
3. **T1b-c:** composición con D2b (`tlsCertificateForensics`), tras integrar T1b-a.
4. **T1b-d:** cabeceras, HTTP y DNS según la misma regla.

## 7. Criterios de aceptación y pruebas

- Rojo: `transport-v1-untrusted-facts.spec.ts` (existente). Verde cuando un `transportHsts` no confirmado no se publica.
- Verde adicional: discrepancia de fingerprint → `unknown` con `verification_mismatch`; observación propia fallida → `verification_unavailable`; coincidencia → hecho publicado desde la observación propia.
- SSRF: destino privado o no autorizado rechazado por la observación propia (prueba con DNS simulado).
- Contratos existentes que cambian y deben actualizarse en la misma tarea (norma 31): `transport-v1-executor.spec.ts` líneas 327–372 (prueban que `transportHsts` del cable se acepta tal cual), y las pruebas de `transport-v1-egress-ipc.spec.ts` y `transport-v1-egress-broker.spec.ts` que esperan `hstsPolicy` del sandbox.
- Prueba de regresión del tope TLS (R7).
- Recorrido integrado: `IsolatedTransportV1Executor` con un hijo que miente, comprobando que el resultado final no contiene hechos no verificados (norma 22).

## 8. No verificado

- No se revisó `compose.production.yaml` ni la configuración de red del worker: no consta si el proceso de confianza tiene hoy salida de red.
- No se ejecutaron suites completas de core/worker en esta tarea; solo el espec rojo.
- Pendiente de decisión del desarrollador: A o D, y la aprobación de salida de red del proceso de confianza.
