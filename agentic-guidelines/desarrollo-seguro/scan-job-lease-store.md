# Almacén PostgreSQL del ciclo de leases de análisis

## Alcance

Extraer a `PostgresScanJobLeaseStore` las operaciones de escritura/administración
del ciclo de trabajo: progreso, claim, recuperación de leases vencidos,
renovación y fallo/reintento. `PostgresScanStore` conserva sus métodos públicos y
delega en este adaptador.

## Límites

- Mantener sin cambios SQL, parámetros, valores predeterminados, validaciones,
  excepciones y datos devueltos.
- Mantener los tipos públicos desde el punto de entrada actual y evitar una
  dependencia circular del adaptador hacia `PostgresScanStore`.
- Conservar la clase y la identidad de `ScanLeaseLostError` exportada desde el
  punto de entrada existente; `completeScan` también sigue produciéndola.
- No mover admisión, lectura de informes, finalización del análisis, migraciones,
  lógica de retry en UI ni políticas de negocio.
- No añadir dependencias ni cambiar el esquema o los perfiles de análisis.

## Criterios de aceptación

1. Los cinco métodos de lease/progreso están implementados en un módulo pequeño
   con pruebas unitarias directas para contratos, validaciones y errores.
2. `PostgresScanStore` conserva las firmas públicas y la suite existente de
   PostgreSQL verifica el ciclo real de claim, vencimiento, renovación, fallo y
   reintento.
3. No cambia el flujo integrado de entrada a trabajo terminado ni la lectura y
   presentación del informe.
4. Se ejecutan localmente calidad, PostgreSQL 19, navegador/Lighthouse, LAB-01,
   LAB-04, auditoría de dependencias, Sonar y escaneo de imágenes antes de CI.
   Deploy queda omitido durante P4.
