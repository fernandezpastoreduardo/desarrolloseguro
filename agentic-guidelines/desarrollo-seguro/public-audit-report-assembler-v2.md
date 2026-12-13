# T12-C3: ensamblador inicial de informe público V2

## Alcance

Este incremento implementa un módulo puro Worker que construye un
`PublicAuditPublishedReportV2` inicial desde un `PublicAuditRunV2` validado,
facts deterministas correlacionados y una proyección de resultados ya
saneados. La identidad `reportId` la entrega el processor; el módulo no genera
identidades, no llama a Luna, no realiza red, no persiste y no modifica V1,
auditoría privada, API, scheduler, sellos ni certificación.

El ensamblador permite una proyección de hallazgos vacía. No inventa hechos,
evidencias, fuentes, consecuencias legales, flujos de datos ni receptores. La
primera entrega establece la frontera comprobable y valida el agregado V2 con
los parsers Core y el registro causal real. No reemplaza el processor ni
pretende habilitar publicaciones productivas.

## Contrato

`assemblePublicAuditReportV2(input, causalValidation)` recibe una entrada de
claves cerradas con:

- RunV2 previamente parseado y FactsV2 originales de la misma ejecución;
- `reportId` UUID distinto de `runId`;
- proyecciones allowlisted de hallazgos, grupos causales, fuentes, evidencias,
  flujos y consecuencias legales;
- estado observado de receptores, diagnósticos y limitaciones;
- contexto efímero opcional requerido para validar causalidad de la URL
  solicitada. Ese contexto solo se pasa al callback confiable y nunca se copia
  al resultado.

El módulo deriva campos duplicados del Run (host, destino, fases, navegación,
mediciones, cobertura y timeline) exclusivamente desde el Run. La rúbrica y la
nota se calculan/validan con los parsers Core; no se aceptan como entrada.
Resumen, estado, causas y cobertura siguen las reglas Core, incluida nota nula
si la cobertura esencial es insuficiente. La salida se valida con
`parsePublicAuditPublishedReportV2` y el registro causal real recibido por el
port. Nunca usa `parsePublicAuditStoredReportV2` para publicar ni un callback
permisivo por defecto.

## Criterios de aceptación

1. TDD: caso válido completo con nota y caso incompleto sin cifra, ambos
   correlacionados al mismo Run y Facts.
2. Rechaza UUID inválido/igual al run, host/fechas/estados divergentes,
   referencias faltantes, claves extra, evidencia determinista distinta y
   proyecciones incompatibles con la rúbrica.
3. La regla de 404 solo acredita evidencia de la URL introducida cuando el
   callback causal Core confirma hechos, evidencia y contexto efímero; el
   ensamblador no almacena URL/path/query/fragmento ni altera la regla.
4. Si el callback causal falta, lanza, o rechaza un grupo acreditado, no
   retorna informe publicable. Hallazgos candidatos sin evidencia suficiente
   no obtienen penalización.
5. Resultado sin bytes brutos, secretos, campos fuera de contrato o datos
   causales efímeros. No hace I/O ni requiere dependencias nuevas.
6. Documentar el contrato implementado en `doc/`, actualizar `wanna-bes.md`
   solo para trabajo realmente completado y mantener intactas regresiones
   privadas.

## Proyección de causa técnica a diagnóstico público

RunV2 conserva causas técnicas internas como `baseline_response_missing` y
`capture_timeout`. ReportV2 mantiene cada `causeCode` exacto en timeline y
cobertura, y añade `diagnosticCode: "assessment_incomplete"` para la
composición del diagnóstico público. El assembler añade un diagnóstico
`assessment_incomplete` por cada etapa incompleta y control no observado que
falte en el input; conserva los demás diagnósticos saneados recibidos. No
traduce ni sustituye causas técnicas. Core verifica igualdad de causas contra
RunV2, el diagnóstico asociado por etapa/control y las claves allowlisted. El
adaptador estructural V1 usa `diagnosticCode` durante la validación y lo omite
del DTO. El catálogo de diagnósticos acepta aditivamente el código genérico;
los DTO y parser de informes V1 y los informes históricos no se reescriben.

La etiqueta genérica es únicamente un estado de composición. La etapa y el
`causeCode` conservado dan el detalle técnico; el contenido humano debe
presentar ambos por separado y no atribuirles una infracción o perjuicio.
Una causa o diagnóstico faltante/desconocido falla cerrado.
