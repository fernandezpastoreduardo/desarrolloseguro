# Segunda interpretación de Luna tras consultar una fuente v1

## Alcance del incremento T10-I1

Componer el análisis inicial con el broker de fuentes T10-F y el contexto
documental T10-D/E. Cuando Luna solicita una fuente registrada y el lector la
recupera correctamente, hacer una segunda llamada de análisis con ese extracto
como `untrustedText`. No conectar aún este flujo a jobs, worker composition,
persistencia, API o informe (T12).

## Comportamiento y límites

- Hacer exactamente una llamada inicial a Luna.
- Validar y despachar como máximo la solicitud estructurada de esa respuesta.
  Solo `retrieve_registered_source` se ejecuta en este incremento; otras
  solicitudes devuelven un estado explícito sin captura, lectura ni llamada
  externa adicional.
- El broker resuelve `sourceRef` y `version` contra el run y catálogo exactos.
  No se recibe destino de red desde Luna.
- Solo con una fuente validada y recuperada hacer una segunda llamada a Luna,
  pasando el objeto completo del lector al cliente existente, que vuelve a
  construir y validar el contexto saneado. No invocar el modelo si la fuente no
  está disponible, falla la validación o se cancela.
- La segunda respuesta es terminal en este flujo. No ejecutar su posible nueva
  solicitud de herramienta. El total máximo es dos llamadas de IA y una lectura
  de fuente por ejecución.
- Devolver respuestas inicial/final validadas, un estado y una causa categóricos
  allowlisted, nunca el texto, URL, cuerpo ni error del lector. El extracto solo
  vive en memoria para construir la segunda petición y no se loguea ni persiste.
- Una respuesta final con `toolRequest` no nula queda pendiente, sin ejecutarla.
  No cambiar automáticamente hallazgos candidatos a acreditados.
- Reutilizar cliente, parser, broker y lector existentes. No añadir dependencias
  ni tocar la auditoría privada.

## Aceptación TDD

1. No solicitud: una llamada al modelo y cero lecturas.
2. Fuente registrada válida: un análisis inicial, una lectura y un análisis
   final con el extracto validado.
3. Fuente no disponible, otra herramienta o cancelación: sin segundo análisis;
   códigos categóricos sin el documento ni datos de red.
4. No se repite una lectura ni se ejecuta una solicitud de la respuesta final.
5. Pruebas adversariales demuestran que el texto de fuente no aparece en
   instrucciones, errores, logs ni resultado, y queda solo bajo
   `untrustedText` del cliente existente.
6. Suite Worker, typecheck, lint, build y Quality Gate local pasan. Documentar
   el comportamiento humano en `doc/`; no retirar ideas de `wanna-bes.md` salvo
   que se implemente una idea aplazada.

## Fuera de alcance

Rechecks deterministas, composición con inspección visual en un único
presupuesto de IA, tercera llamada, selección automática de fuente, fuentes no
registradas, jobs, persistencia, API o informe.
