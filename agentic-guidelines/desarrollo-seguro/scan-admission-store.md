# Almacén PostgreSQL de admisión de análisis

## Alcance

Extraer el registro de dominio y las solicitudes de admisión a
`PostgresScanAdmissionStore`: `ensureDomain`, `ensureFreshScan`,
`requestOnDemandScan` y `requestOnDemandTargetScan`. `PostgresScanStore` conserva
su interfaz existente y delega estas operaciones.

## Límites

- Conservar exactamente SQL, argumentos, parseo de resultados, excepciones y
  comportamiento de URL/ruta/query.
- Mantener los tipos públicos accesibles desde `scan-store.ts` sin dependencias
  circulares.
- No alterar funciones SQL, límites de admisión/rate limit, esquema, políticas
  por cliente, worker ni presentación.
- No introducir dependencias.

## Criterios de aceptación

1. El adaptador tiene pruebas unitarias directas para parámetros, resultados
   válidos e inválidos, y validación de hostname frente a URL objetivo.
2. La suite PostgreSQL verifica la admisión real y las restricciones actuales.
3. `PostgresScanStore` conserva firmas y resultados públicos; calidad local,
   PostgreSQL, navegador/Lighthouse, LAB-01, LAB-04, auditoría, Sonar y análisis
   de imágenes pasan antes de CI.
4. No cambia el proceso integrado ni sus políticas. Deploy queda omitido durante
   P4.
