# Lectura PostgreSQL de informes públicos

## Propósito

Separar del almacén de trabajos la adquisición de informes públicos por ID y la
lista histórica por hostname. El nuevo adaptador encapsula exclusivamente esas
consultas PostgreSQL y entrega las filas al mapeador existente de informes.

## Alcance y límites

- Crear `PostgresPublicScanReportReader` para las operaciones de lectura pública
  por identificador y de historial.
- Mantener exactamente columnas, joins laterales, filtros de exclusión, orden,
  límite máximo, parámetros y errores actuales.
- El mapeo y validación de filas permanecen en el parser actual. La clase no
  modifica ni interpreta conclusiones, criterios, evidencia, certificación o
  puntuaciones.
- `PostgresScanStore` delega las dos lecturas. Conserva trabajos, admisión,
  leases, escritura de informes, certificación y demás consultas.
- Sin migraciones, cambios de contrato, semántica, dependencias ni cambios al
  esquema PostgreSQL.

## Aceptación

1. Pruebas directas del adaptador verifican query, parámetros, mapeador y límites
   del historial.
2. Las pruebas existentes del `PostgresScanStore` conservan el mismo informe y
   el mismo historial con los fixtures actuales.
3. La suite PostgreSQL comprueba las consultas reales, joins, orden y proyección
   pública para informes actuales e históricos.
4. Ejecutar quality, PostgreSQL, auditoría, E2E, Lighthouse, LAB-04 y Sonar antes
   de push. No desplegar durante P4.
