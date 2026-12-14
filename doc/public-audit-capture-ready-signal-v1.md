# Señal de disponibilidad de captura pública v1

Este incremento implementa el contrato interno entre el cliente del Worker y
el coordinador runtime para confirmar que el coordinador ha registrado una
captura pública antes de que el runner empiece. No cambia la API pública ni
persiste el identificador de análisis en informes.

## Request y correlación

El request del protocolo runtime admite opcionalmente
`publicAuditAnalysisId`, un UUID canónico asociado al análisis público. El
parser valida el campo junto con el hostname normalizado y los límites
existentes. Los requests que no lo incluyen conservan el intercambio anterior.

La ruta explícita del cliente, `executeWithPublicAuditCaptureReady`, envía el
identificador y espera una señal correlacionada antes de entregar el callback
al caller. La señal debe incluir el `requestId` del intercambio y el mismo
`analysisId`; una señal ausente, repetida, inesperada o con valores distintos
falla la ejecución. El callback recibe ambos identificadores. No se convierte
en progreso visible ni se añade al resultado del análisis.

Para un request con el identificador, el coordinador llama primero a la
dependencia inyectada `registerPublicAuditCaptureRendezvous` con el análisis,
hostname, request ID y señal de cancelación. Si el registro no está configurado
o falla, el coordinador termina con el diagnóstico categórico
`executor_application_failed`, sin enviar readiness ni iniciar el runner.
Cuando el registro funciona, el coordinador envía una única línea NDJSON de
readiness y solo después ejecuta el runner. El identificador se elimina del
request que recibe el runner. La función de liberación que devuelve el registro
se llama al completar o cancelar la conexión; la liberación es idempotente.

## Compatibilidad y límites

Los requests históricos y privados, que no llevan `publicAuditAnalysisId`, no
invocan el callback de registro ni reciben la señal; siguen usando el runner y
el resultado anteriores. Se mantienen el framing NDJSON y las cuotas de 4 KiB
por request y 256 KiB por intercambio de respuesta.

Este incremento no conecta la dependencia de registro en la composición de
producción, no crea el socket bridge persistente, no inicia Chromium y no
captura ni guarda tráfico. La conexión del rendezvous al bridge y su recorrido
completo son trabajo posterior; esta señal solo establece el orden y la
correlación necesarios para ese paso.

