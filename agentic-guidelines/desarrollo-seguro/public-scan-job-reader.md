# Lector público del estado de un trabajo

## Alcance

Extraer la consulta y conversión de filas de `readPublicScanJobSnapshot` de
`persistence/src/scan-store.ts` a `PostgresPublicScanJobReader`. La fachada
mantendrá su firma y delegará la lectura.

## Contrato que debe conservarse

- Ejecutar la misma consulta, con los mismos joins, filtros, orden, límite y
  parámetros `[jobId, hostname]`.
- Aceptar solo trabajos `domain-v5` de tipo `requested` y excluir dominios dados
  de baja. Mantener la asociación de informe por `job_id`, hostname y perfil.
- Devolver el mismo snapshot: UUID de trabajo, estado, progreso validado, ID de
  informe y fallo con diagnóstico permitido. Mantener el mapeo de
  `worker_lease_expired` a `executor_failed` y el error
  `public_scan_job_failure_missing`.
- Devolver `null` cuando no exista una fila. Propagar los errores de SQL.
- Reutilizar el parser público de fallos; no duplicar reglas ni filtros.
- Evitar dependencias circulares en ejecución. Los tipos compartidos se pueden
  importar solo como tipos.

## Fuera de alcance

No mover la lectura de dominio ni informes, resolución recursiva de alias,
admisión, leases, persistencia, migraciones o permisos. No cambiar estados,
diagnósticos, criterios legales, puntuaciones, contratos de API, UI ni
dependencias. No desplegar durante P4.

## Aceptación

1. Pruebas propias comprueban SQL y parámetros relevantes, falta de fila,
   `queued`/`running`, `completed` con informe, `failed` con diagnóstico,
   validación de estados/fechas/fallo y propagación de errores SQL.
2. Una prueba de fachada comprueba la delegación sin alterar la firma pública.
3. Pruebas PostgreSQL reales cubren fallo/hostname incorrecto, trabajo completado
   con informe y ocultación tras dar de baja el dominio.
4. Suite, build, gates estáticos, navegador/Lighthouse, LAB-01/LAB-04, PostgreSQL,
   Sonar, auditoría y Trivy locales pasan antes de CI. CI remoto pasa antes de
   integrar. Deploy permanece omitido durante P4.
