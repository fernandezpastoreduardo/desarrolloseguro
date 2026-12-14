# Parser de filas públicas de análisis

## Alcance

Extraer de `persistence/src/scan-store.ts` el mapeo y la validación de las filas
PostgreSQL que alimentan informes, estados de dominio y estados de trabajo
públicos. El parser no abre conexiones ni ejecuta consultas.

## Contrato que debe conservarse

- Mantener los tipos y resultados públicos de `PostgresScanStore`.
- Conservar los nombres de columnas esperados, validaciones, valores nulos,
  mapeo heredado de `worker_lease_expired` a `executor_failed` y el error
  `invalid_public_report_row`.
- Conservar el filtrado de evidencia pública mediante `projectPublicEvidence`,
  la validación de todos los campos del informe y el control de que los datos de
  transparencia interna solo aparecen en la fila permitida.
- Mantener inalterada la consulta SQL, su orden, los joins laterales, el filtro
  por baja del dominio, la resolución de alias y la firma del lector.
- Evitar dependencia circular en tiempo de ejecución: los tipos de entrada y
  salida que estén en `scan-store.ts` se importan solo como tipos.

## Fuera de alcance

No cambiar informes, JSON, permisos, SQL/migraciones, criterios legales,
puntuaciones, redirecciones, políticas por hostname, comportamiento de alias,
estados, UI ni dependencias. No desplegar durante P4.

## Aceptación

1. Pruebas directas cubren filas válidas y campos/tipos inválidos, evidencia
   pública, resumen interno, valores opcionales y código heredado de fallo.
2. Las pruebas unitarias existentes de fachada y las suites PostgreSQL confirman
   que lectura, historial, dominio, trabajo y persistencia integrada conservan
   sus resultados.
3. Pasan los gates locales completos, navegador/Lighthouse, LAB-01/LAB-04,
   PostgreSQL, Sonar, audit y Trivy antes de CI.
4. CI remoto pasa antes de integrar. Deploy permanece omitido durante P4.
