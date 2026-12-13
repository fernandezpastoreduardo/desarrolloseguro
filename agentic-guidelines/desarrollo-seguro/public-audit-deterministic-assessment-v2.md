# Evaluación determinista pública V2

## Alcance

Este incremento conecta únicamente la regla Core ya versionada
`requested_url_final_http_404_v1` con el puerto `assessment` del Processor
público. No crea reglas genéricas de DNS/TLS/HTTP/cabeceras, hallazgos de
privacidad o infracciones legales. No llama a Luna ni crea fuentes. Una
observación fallida o no observada del auditor no es un perjuicio y no se
penaliza.

La URL solicitada que termina en HTTP 404 completa y correlacionada sí es un
hallazgo técnico acreditado de disponibilidad/calidad según la decisión del
producto. La regla Core existente resuelve el response terminal tras
redirecciones y exige el vínculo exacto con la URL, request, Run y medición.
No afirma intención de cebo de indexación ni inspecciona enlaces del DOM.

## Contrato

`createPublicAuditDeterministicAssessmentV2` es puro y recibe una única
composición Run, IDs correlacionados con la claim, contexto de admisión y señal
de cancelación. Usa directamente el validador causal fijo exportado por Core;
no acepta un callback o catálogo alternativo. Produce exactamente
`{ finalRunInput, reportInput }` compatible con el Processor:

- `findings`: cero o un finding producido por
  `evaluateRequestedUrlFinalHttp404V1`, parseado contra evidencia publicada.
- `factGroups`: cero o un grupo `requested_url_unavailable_404_v1` con los
  mismos refs de finding/evidencia, parseado por Core y validado por la regla
  causal Core. Nunca basta con que el nombre de la regla esté allowlisted.
- `sources` y `legalConsequences`: arrays vacíos. Este incremento no acredita
  fuentes externas ni consecuencias legales.
- `finalRunInput`: objeto vacío, porque la regla de disponibilidad no cambia
  los campos del Run. No se sintetizan findings para Run.
- `summaryCode`: `audit_incomplete` si el Run está incompleto; si está completo,
  `accredited_findings` cuando existe el 404, y `audit_complete` cuando no.
- `diagnostics`: sobre `public-audit-diagnostics-v1` con arrays vacíos; el
  ensamblador Report añade causas de cobertura/etapa del propio Run.
- `limitations`: lista pública de códigos vacía; no se inventan limitaciones.

La identidad del finding es un UUID distinto de analysis/run/request/report,
generado antes de invocar el adapter por el Processor. Advisories Luna quedan
separados y no cambian esta evaluación.

## Aceptación TDD

1. Rechazar inputs con señal cancelada, claim/IDs cruzados, composición Run no
   correlacionada, contexto de admisión inválido o campos extra.
2. Cubrir 404 terminal inicial y posterior a redirect, las dos ramas, refs
   únicas y correlación con la evidencia publicada.
3. No crear finding para no-404, respuesta incompleta, destino terminal sin
   correlación o URL/request distintos.
4. Pasar findings y grupo causal por parsers/validador Core; con Run esencial
   completo la rúbrica da 92 para el único finding moderado, y con cobertura
   esencial incompleta retorna `score: null` aunque preserve el finding
   acreditado.
5. Mantener `sources: []`, `legalConsequences: []`, sin contenido bruto y sin
   cambios en auditoría privada, sello, certificación o scheduler.
6. Documentar el adapter terminado en `doc/`; ejecutar pruebas de módulo,
   contrato, integración del Processor, Worker completo y regresiones privadas
   aplicables. No añadir dependencias ni ejecutar Docker mientras el socket
   siga denegado.

Este adapter solo cubre la regla 404 ya aprobada. Otras penalizaciones exigen
reglas causales y evidencia propias; los parsers y la rúbrica no las autorizan
por sí solos.
