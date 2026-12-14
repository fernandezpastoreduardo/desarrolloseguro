# Diagnósticos y límites de auditoría pública v1

El contrato `public-audit-diagnostics-v1` describe fallos y huecos con códigos
concretos permitidos. Separa el fallo de una etapa, una cobertura no observada
y una observación esencial fallida. Los límites pueden afectar a la ejecución,
una fase o un control. No guarda mensajes de excepción ni datos del sitio.

En esta etapa el contrato todavía no se integra con los trabajos, informes,
API ni almacenamiento. Esa orquestación se especificará y verificará en T12.
El detalle técnico y el catálogo de códigos están en
[`public-audit-diagnostics-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-diagnostics-v1.md).

La suite Core pasó con 697 pruebas, y también pasaron typecheck, lint, build del
workspace y la puerta local de SonarQube Community. Los códigos todavía no se
emiten desde un análisis real; el contrato define cómo registrarlos cuando se
integre el flujo completo.
