# Lector de certificación pública

## Alcance

Extraer a un módulo propio la proyección SQL y el parseo de la certificación beta
que actualmente están dentro de `PostgresScanStore` y se repiten en el lector de
informes públicos. Mantener el mismo esquema, política `beta-0.1`, alias de
columnas, filas admitidas y valores públicos.

## Límites

- No cambiar reglas de elegibilidad, ciclo de vida, puntuaciones, estados,
  emisión/verificación de sellos ni transiciones de certificación.
- No cambiar SQL efectivo, parámetros, joins, alias de columnas ni transacciones.
- No modificar migraciones, permisos de base de datos, API o presentación.
- `PostgresScanStore` conserva sus firmas públicas y delega la lectura de la
  certificación a las funciones del módulo.

## Criterios de aceptación

1. Un único módulo declara la proyección de los cinco campos de certificación y
   valida las filas del informe.
2. Las consultas de informe por ID, historial y vista de dominio conservan las
   columnas y expresiones SQL previas, incluyendo los alias de tabla requeridos.
3. Las pruebas unitarias directas cubren ausencia de certificación, filas válidas
   y datos inválidos; las pruebas existentes de persistencia conservan los
   resultados de integración.
4. La documentación de desarrollo explica el límite del módulo y sus
   comprobaciones.
5. La CI remota se ejecuta solo tras completar localmente los gates aplicables;
   el deploy permanece omitido durante P4.
