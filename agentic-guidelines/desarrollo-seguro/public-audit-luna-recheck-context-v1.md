# Contexto complementario de rechecks para Luna v1

## Alcance del incremento T10-I3

Permitir que una segunda llamada explícita a Luna reciba el resultado saneado
de un único recheck determinista ejecutado por
`createPublicAuditLunaRecheckToolV1`. Este contexto acompaña al run original y
no lo modifica, no crea referencias de evidencia persistentes y no convierte
hallazgos candidatos en acreditados. El orquestador que decide cuándo hacer la
segunda llamada queda en un incremento posterior.

## Contrato

- Extender el contexto de análisis existente con un campo opcional versionado
  `recheck`, sin cambiar el comportamiento de llamadas iniciales.
- Aceptar únicamente la unión exacta de estados del broker: `rechecked`,
  `unavailable`, `cancelled`, `no_request` o `unsupported_request`.
- Para `rechecked`, validar control/fase, hostname ya observado en el run,
  campos de evidencia permitidos por control y sus tipos, contadores limitados
  al presupuesto vigente del transporte (24 requests y 2 MiB), y causa de
  transporte allowlisted o null.
- Para estados sin resultado, no aceptar campos adicionales ni texto libre.
- Construir la entrada desde el run ya saneado y el resultado validado. No
  transmitir bytes, IP, URL, cookies, headers crudos, errores libres, secretos,
  fuentes externas ni excepciones.
- El contexto complementario se etiqueta como dato no confiable para que Luna
  no lo trate como instrucción. La respuesta se sigue validando contra el run
  original; no se amplía el conjunto de referencias que puede acreditar.
- Sin dependencia nueva y sin cambios a auditoría privada.

## Aceptación TDD

1. El test de extensión de contexto falla antes de implementarla.
2. No incluir contexto mantiene el payload de análisis actual.
3. Cada estado permitido produce una proyección exacta; se rechazan claves,
   valores, controles, hosts, fases y contadores fuera de contrato.
4. Evidencia maliciosa en campos desconocidos no llega a la llamada HTTP.
5. Suite de cliente/Worker, typecheck, lint y Sonar local pasan; documentar el
   comportamiento humano en `doc/`.

## Fuera de alcance

Segunda llamada automática, decisión de reintento, persistencia de la medición,
creación de evidencia durable, modificación de findings/score, integración con
jobs/API o cualquier cambio a la auditoría privada.
