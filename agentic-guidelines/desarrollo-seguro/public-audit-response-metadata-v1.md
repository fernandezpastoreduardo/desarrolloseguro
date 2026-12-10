# Metadatos de respuestas de la auditoría pública v1

## Alcance

Este incremento de T06 amplía la cronología de red del navegador con metadatos de respuesta saneados. No almacena cuerpos, valores de cabeceras, parámetros de consulta ni payloads. La decisión pendiente sobre qué cuerpos conservar en bruto se resolverá antes de implementar captura de cuerpos y su custodia.

## Comportamiento

- Cada respuesta asociada a una petición ya registrada conserva su fase, instante y estado HTTP existentes.
- Añade tipo MIME normalizado, longitud declarada cuando sea un entero decimal seguro, y el hostname de `Location` si es un destino HTTP(S) válido.
- Nunca incluye el valor original de `Location`, rutas ni query de ese destino, credenciales, cookies ni valores de cabeceras.
- Si una cabecera falta, es inválida o no se puede leer, su metadato queda en `null`. Un fallo al leer cabeceras no borra el estado HTTP ya observado; las cookies recibidas quedan vacías.
- Los límites actuales de 400 peticiones por flujo y 3 nombres de cookie por petición continúan aplicándose; excederlos declara la captura incompleta.
- El cambio afecta solo al observador de auditoría pública; no altera la proyección privada ni sus contratos.
- Los tres campos son opcionales al leer observaciones históricas; el grabador actualizado siempre los emite, usando `null` cuando un dato no está disponible. Si aparecen, el contrato de salida valida su tipo y rango.

## Aceptación

1. Pruebas demuestran MIME y longitud válidos, rechazo de valores malformados y extracción del host de redirección sin ruta ni query.
2. Pruebas con secretos verifican que nunca aparecen en la serialización de la cronología.
3. Las pruebas existentes de fases, cookies, fallos y límites siguen pasando.
4. El tipo se valida a través del contrato de salida del observador y el flujo integrado de portal permanece compatible.

## Límites

Estos metadatos no demuestran el contenido del cuerpo ni identifican por sí solos a una empresa, operador o jurisdicción. Los WebSockets siguen sin capturar frames en este incremento. La integridad del destino efectivo por salto requiere que el transporte aislado valide cada conexión; registrar `Location` no sustituye esa barrera SSRF.
