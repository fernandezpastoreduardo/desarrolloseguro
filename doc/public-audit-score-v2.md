# Nota de auditoría pública v2

`PublicAuditScoreV2` es el resumen de nota del informe público v2. Mantiene su
versión y causas separadas de ScoreV1 para que los históricos conserven su
contrato.

Los topes de gravedad identifican el grupo causal que los genera. El parser los
reconstruye desde los grupos ya calculados por la rúbrica: un grupo acreditado
grave limita a 50 y uno crítico a 39. Los hallazgos del mismo grupo no
multiplican los topes. Las filas deben corresponder exactamente a esos grupos.

Una nota numérica requiere cobertura esencial completa, valor entre 0 y 100 y
cumplimiento de todos los topes. Una nota no evaluable usa `value: null`, al
menos una causa cerrada y, cuando la cobertura esencial es incompleta o fallida,
incluye `essential_observation_incomplete`; ese código se rechaza si la cobertura
esencial figura completa. El parser valida forma, causas,
topes y límites; el parser de ReportV2 compara el valor con la rúbrica
recalculada. La nota ética no constituye una certificación.
