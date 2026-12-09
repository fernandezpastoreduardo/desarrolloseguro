# Metadatos de solicitudes del navegador público v1

## Alcance

Registrar, por petición de navegador, los metadatos de tipo y tamaño declarados
por sus encabezados HTTP, sin leer ni conservar el cuerpo. Es un incremento de
T06 que no selecciona tipos de payload para la custodia T08.

## Comportamiento

- Normalizar `Content-Type` a su media type en minúsculas, descartando
  parámetros. Valores inválidos o no disponibles se representan como `null`.
- Parsear `Content-Length` como entero decimal seguro no negativo. El campo se
  denomina longitud declarada para distinguirlo del tamaño real del cuerpo;
  encabezados ausentes, inválidos o fuera de rango se representan como `null`.
- No leer `request.postData`, `postDataBuffer`, streams ni valores de campos.
- No conservar valores de encabezados. Se mantiene la proyección existente de
  nombres de cookies y metadatos de respuesta/redirección.
- Los campos nuevos son opcionales al validar observaciones históricas; el
  recorder actual siempre los emite, incluso con `null`.

## Aceptación

1. Un fixture de solicitud POST registra media type y longitud declarada
   normalizados; el payload y valores de encabezados secretos no aparecen en
   la evidencia serializada.
2. Media type mal formado, longitud con formato no decimal o longitud insegura
   producen `null`, sin fallar el recorrido.
3. El contrato de browser acepta eventos históricos sin estos campos y valida
   los campos nuevos cuando aparecen.
4. No cambia el gate de egress, no se permite enviar cuerpos a hosts nuevos y
   no se conecta captura de payloads a almacenamiento.
