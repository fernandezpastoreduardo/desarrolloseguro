# Almacén PostgreSQL de finalización de informes

## Alcance

Extraer de `PostgresScanStore.completeScan` la preparación, validación y escritura
del informe final a un adaptador PostgreSQL dedicado. El cambio es estructural:
no cambia el comportamiento público ni los datos almacenados.

## Contrato que debe conservarse

- Mantener exactamente los tipos, firma pública y resultado `runId` de
  `completeScan`.
- Conservar sanitización de observaciones, evaluación de veredicto, valores
  predeterminados, validaciones y errores actuales.
- Ejecutar la misma función SQL `ds_complete_scan_with_provider_catalog`, con
  la misma secuencia, tipos y serialización de parámetros.
- Mantener atómica la transacción de base de datos y la persistencia de las
  observaciones, métricas, evaluaciones y evidencias.
- Conservar `scan_run_insert_failed` cuando la función no devuelva ID y mapear
  `scan_lease_lost` a `ScanLeaseLostError`.
- La fachada `PostgresScanStore` delega la operación; no duplica lógica ni
  introduce dependencias circulares.

## Fuera de alcance

No cambiar SQL/migraciones, esquemas, reglas de admisión o lease, catálogo,
criterios legales, evaluación, puntuaciones, JSON público, políticas por
hostname, ejecución del worker ni contenido del informe. No añadir dependencias
ni desplegar durante P4.

## Aceptación

1. Pruebas unitarias directas verifican SQL, orden y valores de parámetros,
   validaciones, `runId`, error de resultado vacío y traducción del error de
   lease.
2. Las pruebas PostgreSQL existentes completan un análisis real y verifican
   que el informe y sus evidencias quedan persistidos en la misma transacción.
3. La fachada y los consumidores mantienen su API; los gates locales de calidad,
   navegador/Lighthouse, sandbox, PostgreSQL, escaneo de imágenes y SonarQube
   pasan antes de CI.
4. CI remoto pasa antes de integrar. Deploy permanece omitido durante P4.
