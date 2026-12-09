# Contrato base de la auditoría pública v1

> **Decisión de piloto:** no se conservan originales de tráfico. Esta regla
> sustituye la ruta de custodia a 30 días descrita más abajo; las capturas se
> procesan solo en memoria y los informes históricos guardan evidencia
> saneada. Véase
> [`public-audit-ephemeral-evidence-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-ephemeral-evidence-v1.md).

Este incremento implementa solo el sobre base T03-A. No es el contrato final
del informe público ni está conectado a persistencia o API. Quedan pendientes
subcontratos versionados para hallazgos interpretados, permisos y proyecciones
de evidencia, diagnósticos y límites, y nota/respuesta pública; la secuencia y
sus límites están en
[`public-audit-contract-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-contract-v1.md).

La auditoría pública introduce en Core el sobre estructurado
`public-audit-run-v1`. Este contrato fija cómo representar una ejecución, sus
versiones de perfil/reglas/modelo, etapas, redirecciones, estados de
consentimiento, observaciones con certeza y gravedad, referencias de evidencia
y fuentes, y controles no observados con su causa.

El parser valida un objeto completo y devuelve únicamente campos permitidos.
Rechaza versiones desconocidas, datos extra, hostnames que no sean normalizados,
etapas terminales sin causa, cadenas de redirección incoherentes, referencias
huérfanas o duplicadas, observaciones fuera del intervalo de la ejecución y
colecciones que excedan sus límites. Una ejecución `complete` requiere todas
las etapas completadas, Luna identificado y cobertura esencial completa.

Las observaciones contienen códigos y referencias; no incluyen URLs con rutas
o query strings, cookies, secretos, cuerpos de red ni texto de tráfico. El
tráfico original se descarta al finalizar la captura; no se crea una ruta de
custodia persistente en el piloto. Este contrato base no implementa todavía la
captura, el ciclo efímero, la llamada a Luna ni la escritura del nuevo sobre en
informes: esas integraciones se incorporan en las tareas posteriores. Los
informes históricos y la auditoría privada mantienen sus lectores y formatos
actuales.

Verificación de esta entrega: `public-audit-contract-v1.spec.ts` cubre
aceptación y rechazo del esquema; Core pasa tests, typecheck y lint; el build de
todos los paquetes del workspace termina correctamente. La corrida completa de
cobertura terminó y SonarQube local informó `QUALITY GATE STATUS: PASSED`; para
el scanner se reconstruyó y utilizó el target de desarrollo con Java 21.

En la punta local `1ee4bd1`, la suite Core terminó con 46 archivos y 684
pruebas correctas. El recorrido Worker terminó con 106 archivos, 992 correctas
y 2 omitidas. Estos resultados no sustituyen las pruebas de integración de
persistencia/API ni la lectura de un informe histórico; ambas se ejecutarán en
T12.
