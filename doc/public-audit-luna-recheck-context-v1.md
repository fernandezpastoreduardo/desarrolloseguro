# Contexto de rechecks para Luna

El cliente puede recibir un resultado de recheck ya ejecutado por el broker y
validarlo antes de transmitirlo. El contexto separa ese dato del run original:
solo admite hosts observados, controles y fases conocidos, campos de evidencia
por control, causas de transporte categóricas y el presupuesto vigente de 24
peticiones y 2 MiB.

Los datos del recheck se marcan como no confiables en las instrucciones de
Luna. No se envían cuerpos, direcciones IP, URLs, cookies, cabeceras crudas ni
excepciones. El run y las referencias de evidencia que Luna puede usar para
acreditar hallazgos siguen siendo los originales; este contexto por sí solo no
persiste resultados ni prueba una infracción.

La construcción está disponible en
`buildPublicAuditLunaRecheckContextV1`. La llamada de seguimiento aún requiere
integración explícita desde el orquestador del análisis.

Contrato de agente:
[`public-audit-luna-recheck-context-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-recheck-context-v1.md).
