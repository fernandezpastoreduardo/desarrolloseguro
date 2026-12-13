# Integración contractual Processor V2 → Worker loop → C4

## Alcance

Verificar el contrato integrado sin Docker ni PostgreSQL real entre el
Processor público V2, su assessment determinista 404 y el Worker loop V2 hasta
la llamada al publisher C4. Los ports de admisión, captura, compositores y
publisher son fixtures controlados. La prueba no pretende verificar la
transacción SQL, el runtime Chromium, la API ni un despliegue.

No modifica la cola privada, su processor, stores, scheduler, certificación ni
sello. No habilita el entrypoint público ni configura una implementación de
producción para los ports del Processor.

## Contrato de la prueba

- El loop entrega al Processor una claim con `analysisId === jobId`, una señal
  ligada a lease/shutdown y un callback de progreso. El Processor valida la
  claim, captura una vez, ejecuta Run/Luna/assessment/Report y cleanup.
- El assessment real compone únicamente la regla Core para 404. Para una
  observación esencial incompleta conserva el informe `incomplete` y no exige
  ni permite un score numérico.
- El loop acepta el resultado terminal correlacionado y llama una sola vez a
  `publishV2UnderLease` con `{ run, captureFacts, report }`, el mismo lease,
  el validador causal confiable y el contexto de la URL solicitada.
- El `reportId` generado por el Processor debe coincidir con el contenido del
  Report y con el ID devuelto por el publisher. La prueba también conserva un
  caso fallido/cancelado que nunca publica.
- Un `analysisId` cruzado respecto a `jobId`, un resultado mal formado o una
  pérdida de lease no alcanza C4.

Los outputs del Report composer y publisher usados en esta prueba son dobles
contractuales. La integración con el parser/transacción real de C4 y el lector
API requieren una prueba posterior con persistencia verificable. Esta prueba
no habilita ejecución en producción.

## Verificación

El incremento requiere pruebas de integración Worker que observen orden,
correlación, lease, progreso, cleanup y publicación; typecheck, lint, Worker
completo, contratos LAB y regresiones privadas. No añade dependencias. Sin
Docker accesible no se ejecutan PostgreSQL, Chromium ni smoke del laboratorio.
