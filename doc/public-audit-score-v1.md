# Nota y respuesta pública de auditoría v1

El contrato `public-audit-score-v1` acepta notas enteras de 0 a 100 solo con
observación esencial completa. Una nota no evaluable no contiene cifra y
explica su causa mediante códigos. Los hallazgos graves acreditados limitan el
resultado a 50; los críticos, a 39. La respuesta pública une dominio inicial,
destino final, redirecciones, consentimiento, cobertura, hallazgos saneados y
referencias públicas sin exponer tráfico original. Cada nota identifica la
versión exacta de su rúbrica.

Este contrato no asigna la penalización base ni afecta a certificaciones o
sellos. T11 definirá la rúbrica completa y T12 lo conectará a API, persistencia
y presentación. Los informes históricos siguen usando sus parsers actuales.
Detalles y límites en
[`public-audit-score-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-score-v1.md).

El contrato pasó 701 pruebas Core, el `quality:check` del workspace y la puerta
local de SonarQube Community. La integración con el producto y la verificación
de la fórmula completa quedan para T11 y T12.
