# Verificación de hechos del sandbox en el proceso de confianza (transport-v1)

Estado: **arquitectura decidida (opción A); implementada solo la parte TLS (T1b-1), tras bandera apagada** (hallazgo T-1 de `lote2/informes/dotese-sec.md`). El tope TLS de la norma dictamen 24 **sigue sin activarse**; esta especificación no lo activa ni cambia sus condiciones.

## 1. Problema

El proceso de confianza (worker principal, que consume `ScanExecutorResult`) acepta como hechos lo que devuelve el sandbox (ejecutor hijo → broker → observador), validando solo la **forma** (`parseTransportV1HstsPolicyWire`, `validateProbeResult`, `requestOperation`, `parseTransportV1ExecutorResponse`). No hay procedencia ni firma, y el índice `probes[4]` fija qué sonda aporta HSTS.

Reproducción HSTS (pendiente, tarea T1b-2; reproductor en `lote2/rojo/T1b-transport-v1-untrusted-facts.spec.ts`): una respuesta bien formada con `transportHsts` activo se publica tal cual (`expected { state: 'active', … } to be undefined`).

Efecto sin verificación: los hallazgos de certificado (`tls_certificate_*`, grave) se derivan de datos del sandbox y `transportHsts` se persiste. Cuando se cumplan las condiciones pendientes del tope, un hecho forjado pasaría a ser un hallazgo sobre un tercero.

## 2. Decisiones del desarrollador (registradas 2026-12-24)

- **D1. Opción A.** El proceso de confianza hace su propio handshake con DNS fijado y la política de destinos existente, compara con las afirmaciones del sandbox y publica solo lo confirmado.
- **D2. Alcance.** TLS, DNS, HTTP, cabeceras y políticas: **toda evidencia del sandbox necesita procedencia verificada antes de puntuar**.
- **D3. Salida de red.** La salida de red nueva del proceso de confianza está aprobada **en diseño**. Su activación en producción se decidirá en el despliegue, con revisión de seguridad. Hasta entonces la verificación queda tras una bandera apagada y **no se cambian compose ni firewall**.
- **D4 (no decidida).** La opción D (retirar de la puntuación los hechos no verificados mientras no haya verificación) **no está aprobada**. Con la bandera apagada el comportamiento no cambia y **T-1 sigue abierto** hasta la activación y las tareas T1b-2 en adelante.

Alternativas descartadas: segundo observador aislado (sigue siendo código de sandbox; dos observadores comprometidos pueden coincidir) y firma de la evidencia (la clave estaría en el observador comprometible).

## 3. Inventario de hechos afectados

| Origen en el sandbox | Dónde entra en el proceso de confianza | Uso | Tarea |
|---|---|---|---|
| `tls`: `protocol`, `certificateValid`, `hostnameMatches`, `certificateFailureReason`, `tls10…13Accepted`, `tls1xProbeError` | `checks` DS-TLS-01/02 | Puntúa; hallazgos `tls_certificate_*` (grave) | T1b-1 |
| `headers` `hstsPolicy` y `hsts` | `transportHsts`, DS-HDR-01 | Persistido; tope futuro | T1b-2 |
| `headers`: `nosniff`, `frameProtection`, `referrerPolicy`, `csp`, `finalScheme`, `probeErrorCode` | DS-HDR-01 | Puntúa | T1b-3 |
| `http`: código de estado, redirecciones, esquema final | DS-HTTP-01 | Puntúa; confirma respuestas 5xx | T1b-4 |
| `dns`: clase y número de registros | DS-DNS-01 | Puntúa | T1b-5 |
| Políticas públicas: DS-PRIV-04, `publicPolicyTransparencyAssessment`, declaraciones, documentos, comparación | resultado del ejecutor | Puntúa / publicado | T1b-6 |
| Señales pasivas, cookies, rendimiento y hechos de navegador: DS-PRIV-05/06, DS-QUAL-02, `privacyAssessment`, `legalCookieFindings`, `firstEntryPolicyAccess`, etapa de navegador V2 | resultado del ejecutor y coordinador de navegador | Puntúa / publicado | T1b-7 |
| `tls` `certificateForensics` (rama D2b, sin integrar) | `tlsCertificateForensics` | Registro de certificados | T1b-8 |

## 4. Requisitos

- **R1. Procedencia propia.** Todo hecho del sandbox que puntúe o se persista debe estar confirmado por una observación del proceso de confianza.
- **R2. El sandbox no publica directamente.** Sus afirmaciones son entrada de una comparación. Un valor que no coincide con la observación propia no se publica.
- **R3. Fallo cerrado y no silencioso.** Discrepancia → código seguro `verification_mismatch`; observación propia fallida, ausente o sin presupuesto → `verification_unavailable`. En ambos casos el control queda `unknown` sin evidencia. El código se emite como línea de diagnóstico del worker (`transport_tls_verification`, con `jobId` si existe, control y código; sin hostname ni valores), no como evidencia publicada. Nunca se convierte en hallazgo (regla 2 del diagnóstico 3b-1).
- **R4. Campos verificados, no reenviados.** Lo que se publica sale de la observación propia, no del payload del sandbox.
- **R5. Guardas SSRF reutilizadas.** La conexión propia usa `createEgressDestinationAuthorizer` y `createEgressAuthorizedLookup` (DNS fijado) a través de `createTransportV1NetworkObserver`, sin sustituir ninguno en producción. Solo el hostname del trabajo y el puerto 443; no sigue redirecciones; no conserva cuerpos; sus peticiones y bytes se suman a las métricas del trabajo dentro del presupuesto del perfil (`getTransportBudget`).
- **R6. Sin ampliar permisos ni redes del sandbox.** Ningún cambio en `env` del hijo, `cwd`, `stdio`, socket del broker, compose o firewall. En pruebas, conexiones solo a loopback.
- **R7. Tope TLS intacto.** `evaluatePublicAuditTlsTechnicalCapV1` no cambia y el tope no se activa.
- **R8. Sin proceso de confianza expuesto.** La verificación no escucha ningún socket nuevo.

## 5. T1b-1: verificación TLS

- **Bandera** `DS_TRANSPORT_TLS_VERIFICATION_ENABLED`. Ausente o `false`: el ejecutor es el de siempre, sin conexiones propias. `true`: se envuelve. Otro valor aborta el arranque. **No activar** sin la salida de red aprobada en despliegue: sin ella todo control TLS queda `unknown` (`verification_unavailable`).
- **Punto único.** Decorador del ejecutor del coordinador en `worker-composition.ts`; cubre el recorrido V1 (`ScanJobProcessor`) y la etapa de red V2.
- **Observación propia.** `observeTls`: diagnóstico de certificado como el perfil (`transport-v1`) y sondas de versión solo en los perfiles con DS-TLS-02 (`domain-v3` en adelante). Hasta 5 peticiones HEAD y 20 s. Si el presupuesto restante de peticiones o bytes no alcanza, no conecta.
- **Defecto conocido del observador (sin corregir aquí).** Con sondas de versión y diagnóstico a la vez (el caso del sandbox en `transport-v1`), `observeTls` devuelve la evidencia sin `certificateFailureReason` ni las peticiones del diagnóstico. Corregirlo hace aparecer hallazgos `tls_certificate_*` derivados de datos del sandbox, así que requiere decisión del desarrollador y conviene hacerlo con la verificación activa. Mientras tanto, con la bandera encendida un certificado inválido queda `unknown` con `verification_mismatch`.
- **Comparación.** Por control (DS-TLS-01 y DS-TLS-02), la evidencia saneada propia debe ser idéntica a la del sandbox. Si coincide, se publica la propia; si no, `unknown`. Una afirmación vacía frente a hechos propios es discrepancia. Sin afirmación y sin observación propia no hay nada que publicar ni diagnosticar. El estado y el veredicto se recalculan con las reglas de `core`.
- **Coste aceptado.** Diferencias legítimas (nodos de CDN que negocian distinto, un tiempo de espera en una sonda de versión) dejan el control `unknown`.

## 6. Composición con la rama `nodo/D2b` (sin integrar; no modificada)

D2b envía el registro de certificado por el canal: añade `certificateForensics` en la sonda `tls` (broker, IPC, protocolo, `TransportV1ProbeResult`) y `tlsCertificateForensics` en el resultado del ejecutor, descartando en silencio los registros mal formados (D-3).

1. **Orden:** T1b se integra antes que D2b, o D2b se rebasa sobre T1b.
2. **Mientras T1b-8 no exista,** `tlsCertificateForensics` es una afirmación del sandbox sin verificar, también con la bandera encendida.
3. El registro se acepta solo si `leaf.sha256` y `chainSha256` coinciden con los de la observación propia; lo persistido sale de la observación propia cuando exista; el `jobId` lo asigna el proceso de confianza.
4. Discrepancia o registro inválido: no se persiste y se registra un código seguro (corrige D-3). El contenido del registro nunca se escribe en logs.
5. La retención de 90 días (D-1) necesita dictamen legal; esta especificación no la decide.

## 7. Plan en tareas pequeñas (norma 17)

1. **T1b-1 TLS** (hecha): DS-TLS-01/02 según la sección 5.
2. **T1b-2 HSTS:** `transportHsts` y `hsts` desde la respuesta HTTPS propia. Incorpora el reproductor rojo y actualiza `transport-v1-executor.spec.ts` (aceptación de `transportHsts` del cable), `transport-v1-egress-ipc.spec.ts` y `transport-v1-egress-broker.spec.ts` si cambia su contrato.
3. **T1b-3 Cabeceras de seguridad:** resto de DS-HDR-01, de la misma respuesta propia que T1b-2.
4. **T1b-4 HTTP:** DS-HTTP-01 (HEAD y GET) con redirecciones bajo la lista permitida.
5. **T1b-5 DNS:** DS-DNS-01 con `observePublicDns` propio.
6. **T1b-6 Políticas públicas:** decidir antes si se repite el rastreo en el proceso de confianza (trae y analiza HTML de terceros en el proceso con acceso a base de datos) o si se retiran de la puntuación. **Requiere decisión del desarrollador.**
7. **T1b-7 Señales de página y navegador:** no se pueden repetir sin ejecutar contenido hostil fuera del sandbox. **Requiere decisión del desarrollador** (presumiblemente, que no puntúen).
8. **T1b-8 Registro de certificados (D2b),** sección 6.
9. **T1b-9 Activación en despliegue:** salida de red del proceso de confianza, firewall, compose y revisión de seguridad. No forma parte de ningún cambio de código anterior.

Cada tarea actualiza en el mismo commit los contratos y pruebas que cambie (norma 31).

## 8. Criterios de aceptación y pruebas de T1b-1

- Certificado autofirmado y sandbox que afirma validez → DS-TLS-01 `unknown`, sin `certificateValid`, `verification_mismatch`.
- Certificado correcto y sandbox que inventa un fallo de certificado → `unknown`; no deriva hallazgo.
- Coincidencia (fallo real y certificado válido) → hecho publicado desde la observación propia.
- Observación propia fallida o sin presupuesto → `verification_unavailable`.
- Destino no público (DNS que resuelve a loopback) rechazado por la política existente, sin abrir conexión.
- Bandera apagada: mismo ejecutor y cero conexiones; valor inválido rechazado.
- Recorrido integrado: coordinador (socket Unix) que miente → ejecutor de confianza → handshake real en loopback (norma 22).

## 9. No verificado

- La salida de red real del proceso de confianza: no se ha revisado ni cambiado compose ni firewall, y la verificación no se ha probado contra destinos públicos.
- El tiempo añadido (hasta 20 s por trabajo) frente a los plazos de producción.
