# Nota y respuesta pública de auditoría v1

El contrato `public-audit-score-v1` acepta notas enteras de 0 a 100 solo con
observación esencial completa. Una nota no evaluable no contiene cifra y
explica su causa mediante códigos. Los hallazgos graves acreditados limitan el
resultado a 50; los críticos, a 39. La respuesta pública une dominio inicial,
destino final, redirecciones, consentimiento, cobertura, hallazgos saneados y
referencias públicas sin exponer tráfico original. Cada nota identifica la
versión exacta de su rúbrica.

El módulo independiente de Core `calculatePublicAuditRubricV1` define estos
pesos iniciales: 3 puntos por consecuencia leve, 8 moderada, 50 grave y 61
crítica. Agrupa hallazgos duplicados mediante una referencia explícita al hecho
y penaliza el grupo una sola vez, según su consecuencia acreditada más grave.
Cuando la evidencia acredita organizaciones receptoras distintas, cada
organización posterior a la primera suma 2 puntos, hasta 30 adicionales por
grupo. Cada ID de organización debe llevar referencias a evidencia de su
atribución; una IP, host, servicio o cookie no demuestran por sí solos una
empresa o venta de datos. Candidatos no confirmados no restan puntos. Los topes
por gravedad siguen en 50 y 39.

El cálculo aún no está conectado al productor de hallazgos, informe, API o
persistencia. Antes de publicar notas, esa integración debe proveer grupos de
hechos y conteos de destinatarios verificados. La rúbrica no afecta sellos,
certificaciones ni informes históricos. Sus límites completos están en
[`public-audit-rubric-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-rubric-v1.md).

La rúbrica pasó sus 6 pruebas dirigidas y Core terminó con 754 pruebas. Pasaron
`quality:check` del workspace y la puerta `QUALITY GATE STATUS: PASSED` de
SonarQube Community local. La cobertura se generó en el host, donde Playwright
está disponible; el scanner Java 21 se ejecutó en el contenedor local y recibió
los informes LCOV montados en solo lectura. La integración con producto y el
recorrido de punta a punta siguen pendientes.
