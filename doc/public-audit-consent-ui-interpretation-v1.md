# Interpretación estructurada de la interfaz de consentimiento

`parsePublicAuditConsentUiInterpretationV1` valida una interpretación limitada
del aviso inicial. La respuesta incluye presencia del banner, certeza y hasta
16 controles con intenciones conocidas. Cada control debe referirse por índice
a un nodo accionable de la captura `before_consent`, y su rol y texto deben
coincidir exactamente con ese nodo. Un mismo nodo no puede recibir dos
intenciones distintas.

El parser elimina claves no previstas y no admite HTML, selectores, scripts,
URLs, acciones libres ni afirmaciones legales. El resultado representa una
hipótesis estructurada de Luna, no evidencia suficiente por sí misma para
certificar consentimiento, crear un incumplimiento, cambiar la nota o ejecutar
un click. El transporte visual y cualquier automatización determinista son
incrementos separados.
