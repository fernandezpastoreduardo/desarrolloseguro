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
- **D5.** El observador conserva el diagnóstico de certificado junto a las sondas de versión **solo con la verificación encendida**. Con la bandera apagada no cambia nada.
- **D6.** La salida de red del worker se implementa y mide solo en laboratorio local; en producción no se abre nada. **T1b-9 no se activa.**
- **D7.** Para T1b-6 y T1b-7 se pide proponer la opción más conservadora y declarar sus conflictos (sección 10). Proponer no es aprobar.
- **D8. Puerto 80.** Permitido en la salida del proceso de confianza **solo** hacia el host auditado y su alias `www`, con DNS fijado y la política de destinos, y solo para seguir redirecciones HTTP. No se activa en producción.
- **D9. Saltos.** Mismo host o alias `www`, máximo 3, sin contactar terceros. Una redirección a otro dominio se registra como hecho técnico y no se sigue.
- **D10.** Los informes publicados no se recalculan. **Orden:** T1b-4 antes que I2-2 (spec de I2 en `nodo/I2`, `71a27fcf`; I2 no se implementa desde esta tarea).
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
- **R5. Guardas SSRF reutilizadas.** La conexión propia usa `createEgressDestinationAuthorizer` y `createEgressAuthorizedLookup` (DNS fijado) a través de `createTransportV1NetworkObserver`, sin sustituir ninguno en producción. Solo el hostname del trabajo y su alias `www`. La verificación TLS usa el puerto 443 y no sigue redirecciones; la observación HTTP (T1b-4) usa además el 80 según D8 y D9; no conserva cuerpos; sus peticiones y bytes se suman a las métricas del trabajo dentro del presupuesto del perfil (`getTransportBudget`).
- **R6. Sin ampliar permisos ni redes del sandbox.** Ningún cambio en `env` del hijo, `cwd`, `stdio`, socket del broker, compose o firewall. En pruebas, conexiones solo a loopback.
- **R7. Tope TLS intacto.** `evaluatePublicAuditTlsTechnicalCapV1` no cambia y el tope no se activa.
- **R8. Sin proceso de confianza expuesto.** La verificación no escucha ningún socket nuevo.

## 5. T1b-1: verificación TLS

- **Bandera** `DS_TRANSPORT_TLS_VERIFICATION_ENABLED`. Ausente o `false`: el ejecutor es el de siempre, sin conexiones propias. `true`: se envuelve. Otro valor aborta el arranque. **No activar** sin la salida de red aprobada en despliegue: sin ella todo control TLS queda `unknown` (`verification_unavailable`).
- **Punto único.** Decorador del ejecutor del coordinador en `worker-composition.ts`; cubre el recorrido V1 (`ScanJobProcessor`) y la etapa de red V2.
- **Observación propia.** `observeTls` con las mismas sondas del perfil (`getTransportV1ObserverProfileOptions`) y `keepCertificateDiagnosis`. Hasta 6 peticiones HEAD y 20 s. Si el presupuesto restante de peticiones o bytes no alcanza, no conecta.
- **Diagnóstico de certificado.** Sin `keepCertificateDiagnosis`, `observeTls` con sondas de versión y diagnóstico a la vez (el sandbox en `transport-v1`) devuelve la evidencia sin `certificateFailureReason` ni sus peticiones. La opción lo corrige y solo la pide la verificación: el sandbox no cambia.
- **Comparación.** Por control (DS-TLS-01 y DS-TLS-02), la evidencia saneada propia debe ser idéntica a la del sandbox. Si coincide, se publica la propia; si no, `unknown`. Una afirmación vacía frente a hechos propios es discrepancia, **salvo** cuando la observación propia solo contiene `certificateFailureReason`: entonces se publica ese diagnóstico, cuya procedencia es el proceso de confianza (es lo que envía hoy el sandbox ante un certificado no válido). Con la bandera encendida aparecen por tanto hallazgos `tls_certificate_*` que hoy no se generan. Sin afirmación y sin observación propia no hay nada que publicar ni diagnosticar. El estado y el veredicto se recalculan con las reglas de `core`.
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
4. **T1b-4 HTTP:** DS-HTTP-01 (HEAD y GET) observado por el proceso de confianza, con D8 y D9. Va **antes que I2-2**, que añade la traza de saltos sobre el mismo observador. Puntos a resolver ahí:
   - El máximo de 3 es de toda la cadena. Hoy `requestPinnedHttpUpgrade` sigue el salto `http`→`https` y después `requestPinnedHttps` admite otros 3.
   - Hoy solo se sigue desde `http://` un destino `https:`. Seguir saltos `http://` del mismo host o alias es el cambio de I2-2.
   - Una redirección a otro dominio queda registrada (dominio y estado) sin abrir ninguna conexión, ni DNS, hacia él.
5. **T1b-5 DNS:** DS-DNS-01 con `observePublicDns` propio.
6. **T1b-6 Políticas públicas:** decidir antes si se repite el rastreo en el proceso de confianza (trae y analiza HTML de terceros en el proceso con acceso a base de datos) o si se retiran de la puntuación. **Requiere decisión del desarrollador.**
7. **T1b-7 Señales de página y navegador:** no se pueden repetir sin ejecutar contenido hostil fuera del sandbox. **Requiere decisión del desarrollador** (presumiblemente, que no puntúen).
8. **T1b-8 Registro de certificados (D2b),** sección 6.
9. **T1b-9 Activación en despliegue (no activada).** Requisitos:
   - Red de salida para el worker: hoy solo está en una red `internal`.
   - Puertos TCP 443 y 80, más DNS. El 80 solo se usa para observar y seguir redirecciones HTTP.
   - El firewall filtra por direcciones y puertos, no por nombre: debe negar destinos no públicos, host y redes internas. «Solo el host auditado y su alias `www`» lo garantiza la aplicación (autorizador por hostname, DNS fijado y validación de cada salto), no la red.
   - El worker tiene acceso a la base de datos: la revisión de seguridad debe valorar darle salida o mover la observación a un proceso de confianza aparte.
   - Pasar `DS_TRANSPORT_TLS_VERIFICATION_ENABLED` al worker en compose.
   - No se recalculan informes publicados (D10).

Cada tarea actualiza en el mismo commit los contratos y pruebas que cambie (norma 31).

## 8. Criterios de aceptación y pruebas de T1b-1

- Certificado autofirmado y sandbox que afirma validez → DS-TLS-01 `unknown`, sin `certificateValid`, `verification_mismatch`.
- Certificado correcto y sandbox que inventa un fallo de certificado → `unknown`; no deriva hallazgo.
- Coincidencia (fallo real y certificado válido) → hecho publicado desde la observación propia.
- Observación propia fallida o sin presupuesto → `verification_unavailable`.
- Destino no público (DNS que resuelve a loopback) rechazado por la política existente, sin abrir conexión.
- Bandera apagada: mismo ejecutor y cero conexiones; valor inválido rechazado.
- Recorrido integrado: coordinador (socket Unix) que miente → ejecutor de confianza → handshake real en loopback (norma 22).

## 9. Latencia medida en laboratorio

Laboratorio solo en loopback (2026-12-24, 16 CPU, Node 26.13.1, carga de la máquina entre 7 y 22), con la verificación encendida y un proxy local que añade la latencia de ida y vuelta (RTT). Es el tiempo **añadido por trabajo**, con handshakes reales. Con pocas repeticiones, p95 y p99 equivalen casi al máximo.

| Escenario | n | p50 | p95 | p99 | máx |
|---|---:|---:|---:|---:|---:|
| `transport-v1`, certificado válido, RTT 0 | 100 | 32 ms | 51 ms | 68 ms | 76 ms |
| `transport-v1`, autofirmado, RTT 0 | 100 | 30 ms | 57 ms | 67 ms | 80 ms |
| `transport-v1`, válido, RTT 20 ms | 40 | 0,30 s | 0,33 s | 0,33 s | 0,33 s |
| `transport-v1`, autofirmado, RTT 20 ms | 40 | 0,37 s | 0,39 s | 0,42 s | 0,42 s |
| `transport-v1`, válido, RTT 100 ms | 20 | 1,44 s | 1,45 s | 1,46 s | 1,46 s |
| `transport-v1`, autofirmado, RTT 100 ms | 20 | 1,65 s | 1,66 s | 1,67 s | 1,67 s |
| `transport-v1`, válido, RTT 300 ms | 8 | 4,23 s | 4,25 s | 4,25 s | 4,25 s |
| `transport-v1`, autofirmado, RTT 300 ms | 8 | 4,84 s | 4,85 s | 4,85 s | 4,85 s |
| `transport-v1`, acepta TLS 1.0/1.1, RTT 100 ms | 20 | 1,83 s | 1,85 s | 1,86 s | 1,86 s |
| `transport-v1`, válido, RTT 100 ms, DNS 200 ms | 20 | 2,42 s | 2,44 s | 2,45 s | 2,45 s |
| Peor: servidor mudo | 3 | 18,0 s | 18,0 s | 18,0 s | 18,0 s |
| Peor: RTT 3 s, autofirmado | 3 | 16,0 s | 16,0 s | 16,0 s | 16,0 s |
| Peor: RTT 3 s, válido | 3 | 17,0 s | 17,0 s | 17,0 s | 17,0 s |

`domain-v5` con certificado válido queda en el mismo orden (p50 16 ms, 0,33 s, 1,44 s y 4,24 s con RTT 0, 20, 100 y 300 ms).

**Frente a los plazos:**

- El tope propio es de 20 s; el máximo medido, 18,0 s.
- **V2:** el procesador entero tiene 435 s (`processorTimeoutMs`), que la verificación comparte con la ejecución del coordinador (hasta 435 s por su cuenta) y las etapas de navegador. Resta hasta 20 s de margen: un trabajo que hoy acabe a menos de 20 s del plazo fallaría. No se ha medido la duración real de los trabajos.
- **Arrendamientos:** V1 30 s y V2 60 s, renovados por latido cada 10 s y 20 s; la espera añadida no los agota por sí sola. V1 no tiene plazo absoluto en el procesador.
- El plazo del cliente del coordinador (440 s) no incluye la verificación, que corre después de la respuesta.
- Las sondas de versión y el diagnóstico tienen 2 s: con un RTT de varios cientos de milisegundos o más pueden no completarse, y el control queda `unknown`.
- Las 4 sondas de versión en `transport-v1` no aportan hechos publicados (`core` las descarta en DS-TLS-01). Quitarlas ahorraría la mayor parte del tiempo, pero dejaría de reproducir las sondas del perfil.

El laboratorio no mide resolución DNS real, pérdida de paquetes, servidores remotos ni concurrencia de trabajos. El código está en `lote2/scripts/T1b-latencia.spec.ts` y la salida en `lote2/verde/T1b-1b-latencia.txt`.

## 10. Propuesta para T1b-6 y T1b-7 (no aprobada ni implementada)

**Propuesta conservadora:** no puntuar lo que el proceso de confianza no pueda reproducir de forma verificable. El proceso de confianza no rastrea ni analiza HTML de terceros (tiene acceso a la base de datos) y no ejecuta navegador.

| Deja de puntuar | Controles y hechos |
|---|---|
| T1b-6 | DS-PRIV-04, `publicPolicyTransparencyAssessment`, declaraciones, documentos, comparación de servicios y lectura de la política de cookies de V2 |
| T1b-7 | DS-PRIV-05, DS-PRIV-06, DS-QUAL-02, `privacyAssessment`, `legalCookieFindings`, `firstEntryPolicyAccess`, etapa de consentimiento, regla de ausencia de aviso, hallazgos `tracker_*` y rendimiento de laboratorio |

Efecto sobre las notas, según el código leído:

- **Nota V3:** sus tres dimensiones (`privacy`, `legal`, `performance`) se alimentan solo de hechos de navegador, y las reglas de transporte (TLS, HSTS, cabeceras, HTTP, DNS) están fuera de ellas (`outside_initial`). Ningún sitio tendría nota (`no_evaluable_dimensions`) ni sello, y dejaría de aplicarse el tope 50 de `non_exempt_installation_visible_or_indeterminate`.
- **Evaluación de dominio V1** (`domain-ethics-score.ts`, criterios DS-PRIV-04/05/06 y DS-QUAL-02): 30 de 100 puntos de peso quedan sin evaluar.

**Entra en conflicto con criterios vigentes:**

1. Norma 19 de `AGENTS.md` y `legal-evidence-and-sanctions.md`: las infracciones acreditadas por el auditor con el flujo real de navegador deben nombrarse y «afectar de forma material al resultado». Con la propuesta no afectan.
2. Topes de `public-audit-v2-scoring-dimensions.md` (dictamen 10 §3 y decisiones del dictamen 13: los incumplimientos acreditados conservan sus topes).
3. Decisiones del desarrollador sobre las tres dimensiones de la nota, incluida la de medir y penalizar el rendimiento.
4. Dictamen 16: no penalizar lo no evaluado y «Sin nota» son compatibles en la presentación, pero sus motivos publicables describen fallos de observación, no desconfianza en el propio auditor; haría falta un literal nuevo.

No he encontrado en los dictámenes una exigencia de verificación por un proceso de confianza (búsqueda por palabras, no lectura completa). Por la norma 32 el criterio jurídico del abogado prevalece: **la propuesta requiere decisión del desarrollador y consulta jurídica antes de aplicarse.** Una vez decidido, hay que concretar también si los hallazgos no verificados se siguen publicando sin puntuar o se retiran; D2 solo exige la verificación antes de puntuar.

## 11. No verificado

- La salida de red real del proceso de confianza. Por lectura de `compose.production.yaml`, el worker solo está en `development-security-backend` (`internal: true`, sin salida) y compose no le pasa `DS_TRANSPORT_TLS_VERIFICATION_ENABLED`: T1b-9 debe resolver ambas cosas y revisar el firewall. No se ha cambiado ninguno.
- La verificación no se ha probado contra destinos públicos; el laboratorio no mide DNS real ni pérdida de paquetes.
