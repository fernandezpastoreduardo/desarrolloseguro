# Revisión de comprobaciones deterministas públicas v1

## Alcance de T05

Antes de trasladar comprobaciones al motor nuevo, esta tarea fija qué mide cada
control versionado, qué puede demostrar su evidencia y qué partes del motor
anterior no deben confundirse con un hecho determinista. DNS, TLS,
conectividad, HTTP y cabeceras se miden por código y fixtures, nunca por Luna.
El inventario cubre todos los 13 IDs públicos observados en el código de Core y
Worker en `3e8676585f1dd71541067decbc9cef51e11c5ae6`.

## Inventario y decisión

| Control | Implementación / prueba representativa | Decisión de transición |
| --- | --- | --- |
| `DS-DNS-01` | `pinned-dns-lookup.ts`, `transport-v1-network-observer.ts`; `pinned-dns-lookup.spec.ts`, `privacy-egress-policy.spec.ts` | **Reutilizar resultados deterministas**: solo clase y cantidad A/AAAA. Rechazar cualquier respuesta mixta o especial; no divulgar IP como atribución. No reutilizar la etiqueta histórica de severidad. |
| `DS-TLS-01` | `pinned-https-transport.ts`; `pinned-https-transport.spec.ts`, `transport-v1-network-observer.spec.ts` | **Reutilizar hechos** de certificado, hostname y protocolo negociado. Mantener autorización de certificado diferenciada de una prueba de versión forzada. |
| `DS-TLS-02` | probes por protocolo dentro de `transport-v1-network-observer.ts`; las mismas suites TLS | **Reutilizar con resultado desconocido/inconcluso** ante fallo de resolver, conexión, timeout o protocolo no observable. Solo un rechazo de handshake compatible con la sonda permite concluir que esa versión no negoció. |
| `DS-HTTP-01` | `pinned-http-upgrade.ts`, `pinned-https-transport.ts`, `transport-v1-executor.ts`; `pinned-http-upgrade.spec.ts`, `pinned-https-transport.spec.ts` | **Reutilizar observaciones de respuesta y salto** tras validar T06. La implementación actual limita host/path y no sigue redirects externos; no tomar su destino como final universal. Un 4xx/5xx demuestra estado HTTP, no por sí solo un incumplimiento ético o legal. Un enlace interno comprobado que termina en 404 es un perjuicio de navegación/calidad y debe poder producir un hallazgo puntuable cuando el rastreo futuro pruebe el vínculo; no se trata como inocuo ni hace falta probar intención. Una redirección JavaScript es un hecho separado. La intención de cebo de indexación requiere contexto probatorio adicional. |
| `DS-HDR-01` | `security-header-evidence.ts`, `assessSecurityHeaders`; `security-header-evidence.spec.ts`, `pinned-https-transport.spec.ts` | **Reutilizar hechos deterministas** por respuesta final y esquema. Registrar ausente/no observado por separado de `false`; nunca inferirlo desde Luna. |
| `DS-PRIV-01` | reglas históricas de `scan-check-result-policy.ts`; pruebas de esa política y del legacy profile | **Solo lectura histórica.** Cuenta intentos/bloqueos de un perfil anterior; no distingue fase de consentimiento, destinatario ni propósito. No trasladar la penalización ni usar conteos como hallazgo confirmado. |
| `DS-PRIV-02` | contrato legado de cookies en `scan-profile-contract-policy.ts` y `scan-check-result-policy.ts` | **Solo lectura histórica.** Conteos agregados sin momento ni fase. No sustituye a la comparación antes/rechazo/aceptación/retirada de T07. |
| `DS-PRIV-03` | regla de contenido mixto/navegación en `scan-check-result-policy.ts` | **Solo lectura histórica** hasta definir observaciones por URL, recurso y respuesta en T06; las reglas agregadas antiguas no se copian al nuevo puntaje. |
| `DS-PRIV-04` | `public-policy-crawler.ts`, `public-policy-https-fetcher.ts`, `public-policy-assessment.ts`; suites del crawler, fetcher y evaluación | **Reutilizar descubrimiento y transporte validados** después de T09. Un extractor determinista de frases o una política declarada no acredita por sí sola tratamiento real ni infracción legal. Conservar versión, URL fuente saneada y citas internas bajo el contrato de fuentes. |
| `DS-PRIV-05` | `transport-v1-executor.ts`, `privacy-browser-state-snapshot.ts`, `privacy-browser-observation.ts`, `data/cookie-pattern-catalog.ts`; pruebas de snapshot, observación y executor | **Reutilizar solo el parser de atributos de cookie** tras T07. El snapshot actual no acredita una secuencia de consentimiento ni permite concluir que un prompt visible funcione. |
| `DS-PRIV-06` | descubrimiento estático y `privacy-browser-observer.ts`; tests de browser, `transport-v1-executor.spec.ts` | **Reutilizar contadores como hallazgos de cobertura**, no como identidad o finalidad. T06 reemplaza referencias estáticas por solicitudes/respuestas observadas; T09 valida catálogos y procedencia antes de atribuir vendor. |
| `DS-QUAL-01` | contrato legacy de documento y recursos esenciales en `scan-check-result-policy.ts` | **Solo lectura histórica** hasta que T06 defina la cobertura de navegación nueva. No asimilar el fallo de un recurso cualquiera a una vulneración. |
| `DS-QUAL-02` | perfiles mobile/desktop de `transport-v1-executor.ts`, `speed-index.ts`, `lighthouse-mobile-profile.ts` | **Reutilizar mediciones y diagnósticos**, no una nota ética. Registrar versión del modelo y métricas faltantes por perfil; esta medición no depende de Luna. |

Los perfiles `controls-v1`–`controls-v3` conservan su parser para informes
históricos. `transport-v1` y `domain-v1`–`domain-v5` describen perfiles de
ejecución existentes, no el contrato del motor nuevo. Ninguna regla de
`scan-check-result-policy.ts`, `domain-ethics-score.ts`, `global-score.ts` o
`beta-certification-policy.ts` se reutiliza automáticamente como rúbrica nueva.
T11 define el nuevo cálculo después de que existan observaciones versionadas.

## Criterios de aceptación para la validación de T05

- El inventario incluye cada ID público, su productor, evidencia, pruebas y
  decisión de conservar, trasladar o dejar como solo histórico.
- Las pruebas de DNS prueban A/AAAA, clasificación, listas mixtas, respuestas
  especiales, rebind, timeout, cardinalidad y uso de la IP fijada.
- Las pruebas TLS prueban CA/hostname, selección de protocolo, versión forzada,
  error de handshake, timeout, cancelación, redirect y ausencia de protocolo
  soportado.
- Las pruebas HTTP/cabeceras prueban métodos permitidos, destino final,
  esquemas/puertos, status, redirección, tamaño, headers ausentes y respuesta
  inválida. El control de destino externo queda gateado en T06.
- Métricas de privacidad/política/performance se mantienen separadas de
  afirmaciones legales, atribución de empresas y la nota histórica.
- La ejecución del conjunto afectado usa fixtures locales deterministas; no
  toma un fallo DNS externo del laboratorio como evidencia positiva.
- La auditoría privada y su contrato permanecen sin cambios.

## Resultado de T05

La implementación nueva no consume aún estos controles. En la punta local
`1ee4bd1`, la suite Worker pasó 106 archivos con 992 pruebas correctas y 2
omitidas; Core pasó 46 archivos con 684 pruebas correctas. Incluyen las
pruebas por control enumeradas arriba y los contratos públicos base. Las pruebas
PostgreSQL de T02 pasaron aparte en el clúster aislado. No se modificaron reglas
de scoring ni perfiles existentes. Cuando el motor nuevo integre controles,
captura, consentimiento, procedencia y performance, esas suites tendrán que
validar también sus observaciones productoras y el recorrido integrado.

La Quality Gate local de SonarQube pasó con la cobertura completa de la
transición. Después se añadió al Dockerfile una copia del fixture TLS requerido
por el smoke Chromium; build, smoke aislado, LAB-04 y Trivy se volvieron a
ejecutar localmente y pasaron. Esta verificación no acredita conectividad
pública satisfactoria: los tests de política usan stubs y TLS local; el primer
intento DNS público del laboratorio terminó en `EAI_AGAIN`. La publicación del
motor nuevo exige pruebas repetibles con destino público controlado y sin
convertir ese fallo de red en evidencia positiva.
