# Hallazgos técnicos de cabeceras de seguridad ausentes (V2, corte 3b-2)

## Alcance

Cuando la medición determinista de cabeceras (`DS-HDR-01`) observó el documento principal por HTTPS y una cabecera de seguridad está ausente, el informe V2 publica un **hallazgo técnico acreditado**, uno por cabecera. Sin precepto legal (`classification: "technical"`, `legalBasisRefs: []`). No toca `/app/` ni la auditoría privada.

| Cabecera ausente | Código | Gravedad |
| --- | --- | --- |
| Strict-Transport-Security | `security_header_hsts_absent` | moderate |
| Content-Security-Policy | `security_header_csp_absent` | moderate |
| X-Content-Type-Options: nosniff | `security_header_nosniff_absent` | low |
| Protección de marcos | `security_header_frame_protection_absent` | low |
| Referrer-Policy | `security_header_referrer_policy_absent` | low |

## Reglas

1. Solo hay hallazgo si existe evidencia `headers` en fase `before_consent`, checkpoint `initial`, con el indicador `false`. Sin evidencia (documento redirigido, medición no disponible o fallo del auditor) no hay hallazgo.
2. Un hallazgo por cabecera ausente, cada uno con su grupo causal (`security_header_absent_v1`), certeza `confirmed`, `sourceRefs: []`.
3. La validación causal recalcula el hallazgo desde los hechos medidos; el tipo de evidencia publicada debe ser `headers` y coincidir con la medición.
4. Los hallazgos moderados/leves no limitan la nota; el informe sigue incompleto y sin puntuación mientras falten medidas esenciales.

## Criterios de aceptación

- Core: evaluación por cabecera, copy en español, regla en el catálogo, validación causal (válidos y manipulados).
- Worker: el agregado publica un hallazgo y grupo por cabecera ausente; sin cabeceras ausentes no publica ninguno; recorrido por PostgreSQL y `ds_api`.
