# Hallazgos técnicos de transporte en V2 (corte 3b-3)

## Alcance

Dos hallazgos técnicos acreditados del informe V2 que nacen de la medición de transporte que V2 ya ejecuta. Ninguno lleva precepto legal (`classification: "technical"`, `legalBasisRefs: []`, `sourceRefs: []`). No tocan `/app/`, la auditoría privada ni los reportes V1.

| Hallazgo | Código de hallazgo | Regla causal | Gravedad | Tope de nota |
| --- | --- | --- | --- | --- |
| A. Protocolos TLS obsoletos aceptados | `tls_obsolete_protocols_accepted` | `tls_obsolete_protocols_v1` | moderate | ninguno |
| B. Sin redirección a HTTPS o final en HTTP | `https_redirect_missing` | `https_redirect_missing_v1` | grave | 50 |

## Decisiones del desarrollador

1. **A (2026-12-23):** V2 mide si el dominio acepta TLS 1.0 y TLS 1.1 (el control V1 `DS-TLS-02`). Se publica **un solo** hallazgo técnico que lista en el detalle las versiones aceptadas. Gravedad moderada, sin tope de nota.
2. **B (2026-12-23):** V2 mide la transición http→https con la evidencia `http`. Se publica un hallazgo técnico acreditado cuando la versión `http://` sirve contenido sin redirigir a `https://`, o cuando la cadena de redirecciones termina en `http://`. Gravedad grave con tope de nota 50, igual que los problemas de certificado.
3. **B, corrección de premisa (2026-12-23):** el borrador inicial pedía una petición HEAD/GET adicional a `http://<dominio>`. Al revisar el código se comprobó que `DS-HTTP-01` ya abre esa petición como primer paso (`requestPinnedHttpUpgrade`, `worker/src/pinned-http-upgrade.ts`) y que el adaptador V2 la descartaba cuando `finalScheme` era `http`. **Decidido por el desarrollador tras corregir la premisa: se reutiliza la petición de DS-HTTP-01, sin petición adicional.** El adaptador conserva `finalScheme: "http"` como evidencia `http`.
4. **Textos:** los títulos y descripciones nuevos son provisionales y no bloquean. Se añaden a `textos-a-comprobar-por-el-abogado.md`.
5. **Sin preceptos legales ni sanciones** en el copy ni en la evidencia.

## Reglas comunes

1. Sin evidencia no hay hallazgo: medición no disponible, timeout, presupuesto agotado, IP no pública, handshake incompleto o fallo propio del análisis nunca producen hallazgo (norma de los cortes 3b).
2. Un hallazgo solo se acredita desde hechos medidos en la fase `before_consent`, checkpoint `initial`. La validación causal recalcula el hallazgo desde esos hechos; un hecho manipulado no lo acredita.
3. La versión de `/app/` (V1) no cambia: el perfil `domain-v1…v5` conserva sus sondas exactas.

## A. Protocolos TLS obsoletos aceptados

### Medición

- `DS-TLS-01` gana dos campos booleanos, `tls10Accepted` y `tls11Accepted`, que solo existen cuando el perfil `transport-v1` pide la sonda de versiones. `true` = el handshake HTTPS con esa versión se completó; `false` = el servidor la rechazó (`tls_handshake_failed`); ausente = no medido (error propio, timeout, presupuesto).
- Para `transport-v1` la opción `probeTlsVersions` pasa a `true`. Los perfiles `domain-v1…v5` no cambian.
- La sonda de versiones prueba las cuatro versiones (TLS 1.0 a 1.3) reutilizando `TLS_VERSION_PROBES`. Cuatro peticiones extra están dentro del presupuesto de 24 peticiones por análisis; el informe debe comprobarlo.
- Si el presupuesto se agota durante las sondas, `DS-TLS-01` queda no disponible. Es el comportamiento actual del presupuesto y no se cambia.

### Reglas

1. Hallazgo si `tls10Accepted === true` o `tls11Accepted === true`. Un solo hallazgo, con todas las versiones aceptadas en su evidencia (`tls` por versión).
2. Sin hallazgo si ambos valores son `false` o ausentes.
3. Gravedad `moderate`, certeza `confirmed`, sin tope de nota.

### Contrato publicado de las versiones

- El hallazgo publicado lleva `acceptedVersions`: lista cerrada de los valores `"TLS 1.0"` y `"TLS 1.1"`, en ese orden fijo, sin texto libre, sin duplicados ni listas vacías. Solo existe en `tls_obsolete_protocols_accepted`; es obligatoria en el hallazgo acreditado y prohibida en el resto de hallazgos. Un candidato puede omitirla.
- Se proyecta desde la evidencia acreditada: `"TLS 1.0"` si `tls10Accepted === true`, `"TLS 1.1"` si `tls11Accepted === true`, sobre las mismas filas que el hallazgo.
- La validación causal compara la lista con la que sale de las mediciones; una lista distinta o ausente invalida el grupo. El contrato V1 (`public-audit-findings-v1`) no cambia para los demás códigos.

### Textos publicados (dictamen 21, A.1)

- Título: «El servidor acepta versiones obsoletas de TLS».
- Descripción: «Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales.». El marcador se rellena con `acceptedVersions` unidas por « y » (`TLS 1.0 y TLS 1.1`).
- La resolución de copia exige una lista cerrada no vacía; sin ella lanza `public_audit_tls_versions_missing` y no publica una descripción por defecto. Los presentadores pasan `acceptedVersions` del hallazgo.

### Criterios de aceptación

- Core: campos nuevos en la evidencia `tls` (medición, captura y publicación), evaluación `tls_obsolete_protocols_accepted` con `acceptedVersions`, copy con literales del dictamen y marcador, regla causal y validación causal con válidos y manipulados (lista distinta, ausente).
- Web: el informe muestra título y descripción del dictamen con las versiones acreditadas (`technical-findings-presenter.spec.ts`).
- Worker: el adaptador transmite los campos; el agregado publica el hallazgo solo si hay versión obsoleta aceptada; el perfil `transport-v1` pide la sonda y `domain-v1…v5` no cambian.
- Recorrido integrado: un servidor que acepta TLS 1.0 produce el hallazgo; uno que solo acepta 1.2/1.3 no lo produce.

## B. Sin redirección a HTTPS o final en HTTP

### Medición

- La petición de `DS-HTTP-01` ya existente (`GET http://<host>:80/`) es la fuente. No se añade ninguna petición.
- Evidencia `http` de la portada: `finalScheme` `http` con `statusCode` y `redirect` (cuando lo hay).

### Reglas

1. Hallazgo si la respuesta de la portada se obtiene por `http://` y el estado es 2xx (sirve contenido sin HTTPS), o si es un 3xx cuya cadena termina en `http://`.
2. Sin hallazgo si la respuesta final es `https`, si la respuesta es 4xx/5xx (eso lo cubre otra regla), o si la medición no está disponible.
3. Certeza `confirmed`, gravedad `grave`, tope de nota 50 (`https_redirect_missing` en el catálogo de topes).

### Criterios de aceptación

- Core: evaluación, copy, regla causal, tope de nota y validación causal con válidos y manipulados.
- Worker: el adaptador conserva `finalScheme: "http"` en lugar de devolver `http_metadata_unavailable`; el agregado publica el hallazgo; los casos con `https` no cambian el informe.
- Recorrido integrado con evidencia real en la sonda de transporte.

## Verificación

- El informe V1 (`/app/`) queda idéntico (pruebas existentes sin modificar).
- Si el informe de un sitio sin estos hechos no cambia, la prueba de regresión lo demuestra.
- Gates locales: tests de core y worker afectados, typecheck, lint. PostgreSQL solo si el corte toca persistencia.
