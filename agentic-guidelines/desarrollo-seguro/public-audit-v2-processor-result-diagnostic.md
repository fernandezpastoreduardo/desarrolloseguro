# Diagnóstico de un resultado de procesador rechazado

Cuando el bucle del worker rechaza el resultado del procesador (`public_processor_result_invalid`), el evento lleva
`resultRejection` con la parte que no cumple el contrato: `analysisId`, `browserDiagnosticOnComplete` (diagnóstico válido en un resultado completo), `browserDiagnostic`, `consentDiagnosis`,
`resultKeys`, `resultIds`, `requestedUrl404Context`, `captureFacts`, `run`, `report` o `failureShape`.

El vocabulario es cerrado: no salen claves, valores ni texto de la página. El canal descarta el evento si el nombre no
está en la lista. No cambia qué resultados se aceptan ni cómo termina el trabajo.
