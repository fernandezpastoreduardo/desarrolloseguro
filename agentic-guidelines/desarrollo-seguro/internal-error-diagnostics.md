# Diagnóstico interno de errores durante beta

## Objetivo

Durante la beta, los fallos de elaboración de informes deben dejar en los logs
internos información suficiente para identificar la excepción original y su
origen sin depender de un código genérico ni de repetir scans a ciegas.

## Alcance y límites

- Registrar en los logs del servidor el nombre, mensaje, stack y cadena de
  `cause` de excepciones no controladas en el worker, también cuando el error
  tenga un código operativo conocido.
- Capturar también la excepción original en el punto donde falla una sonda de
  red, junto con hostname, operación (DNS, TLS, HEAD, GET, cabeceras), código
  operativo y métricas de transporte ya disponibles. Las capas que envuelven
  errores de red deben preservar su `cause`.
- Asociar cada evento con etapa, hostname público auditado e identificador del
  job para correlacionar el intento con el estado del informe.
- Acotar tamaño y profundidad, preservar saltos de línea como JSON y manejar
  valores que no sean instancias de `Error` sin serializar objetos arbitrarios.
- La información detallada es exclusivamente interna y no puede aparecer en
  el frontend, DTOs públicos, informes, respuestas API ni persistencia del
  resultado. Los campos públicos `failureCode` y `failureDiagnostic` siguen
  siendo categorías allowlisted.
- Emitir el evento sin alterar el resultado del job aunque falle el sink de
  logs. No registrar el HTML, cookies, cabeceras, payloads del navegador ni
  contenido de documentos.
- Esta instrumentación de beta permite mensajes y stacks de errores ligados a
  sitios públicos. Revisar y retirar o endurecer el detalle antes de declarar
  estable el procesamiento de informes.

## Criterios de aceptación

1. Un fallo en ejecución y otro en persistencia producen un evento JSON interno
   que identifica hostname, job, etapa, excepción, stack y causas encadenadas.
2. Una excepción capturada por una sonda produce un evento interno con la
   operación y excepción original; el resultado del control conserva su
   categoría pública acotada y no incluye el detalle interno.
3. Los eventos conservan `failureCode` y `failureDiagnostic` categóricos que
   ya consume el estado público.
4. Las pruebas demuestran que los detalles no llegan al estado API, DTOs ni
   informes, y que un fallo al escribir telemetry no altera el job.
5. El recorrido integrado desde la petición de scan hasta fallo/reintento o
   informe terminado conserva diagnósticos suficientes para distinguir
   ejecución, validación y persistencia.
