# Informe público de auditoría v2

`PublicAuditPublishedReportV2` publica una auditoría enlazada a su
`PublicAuditRunV2`. Conserva las secciones públicas existentes y añade eventos
por rama, mediciones deterministas, grupos causales versionados y ScoreV2. El
parser exige coincidencia con el Run en identificadores, objetivo, destino,
perfil, tiempos, estado, redirecciones, etapas, consentimiento, cobertura,
fuentes y mediciones. Cuando los dos baselines no acuerdan un destino común,
el informe conserva `finalHostname` y `finalScheme` como `null` y no muestra
una cifra si la cobertura esencial quedó incompleta.

La rúbrica se recalcula desde hallazgos, evidencia y grupos. Cada grupo conserva
su regla causal; el host la valida antes de aceptar una penalización. Los
hallazgos acreditados sin relación causal demostrada se rechazan para que el
ensamblador los rebaje a candidatos antes de construir el informe. ScoreV2
vincula los topes de gravedad al grupo causal y debe coincidir con la rúbrica
recalculada. La nota expresa una valoración ética y no constituye una
certificación.

El parser de ReportV1 y los informes históricos permanecen estrictos y sin
cambios. Los informes v2 no incluyen originales de captura, payloads, cookies,
URLs completas ni cabeceras arbitrarias.
