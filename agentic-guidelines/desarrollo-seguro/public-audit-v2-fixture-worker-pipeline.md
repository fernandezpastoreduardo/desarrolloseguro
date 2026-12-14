# Recorrido V2 de fixture hasta informe persistido

## Propósito

Conectar el capturador público V2 con un consumidor Worker y comprobar un recorrido vertical antes de exponer nuevas solicitudes públicas. Un trabajo de un sitio fixture local debe producir un `ReportV2` persistido, recuperable por la API de lectura existente y visible en `/app/v2/`.

## Alcance

- Componer el Worker V2, su cola y sus stores dedicados. La integración con el Worker compartido debe quedar desactivada por defecto y mantener separados el processor privado, las rutas privadas y el scheduler.
- Conceder `ds_worker` únicamente las funciones SQL V2 necesarias y protegidas por lease; no darle permisos directos de tabla ni permisos de admisión.
- En las pruebas de integración, crear trabajos sintéticos para una fixture controlada en el laboratorio local. Este incremento no añade un endpoint público de admisión, botón de inicio ni trabajo programado.
- Conectar captura, comprobaciones deterministas, análisis Luna, composición de `RunV2`/`ReportV2`, validación causal y publicación atómica bajo el lease del job.
- La validación causal que autoriza la publicación procede del catálogo versionado de Core; el store no acepta validadores ni reglas suministrados por quien lo llama.
- El agregado se limita a 16 MiB antes de serializarlo. La validación previa rechaza ciclos, profundidad excesiva, accesores y valores que no sean JSON simple.
- Usar el presupuesto existente de hasta 16 MiB efímeros por análisis. No persistir tráfico bruto; publicar solo la evidencia saneada necesaria para el informe.
- En producción, Luna es el único modelo de IA y se accede por la configuración aprobada. Las pruebas usan dobles deterministas; no introducen fallback de modelo ni llamadas reales a IA.
- Reutilizar la API e interfaz de lectura V2 existentes para demostrar que el informe publicado es el mismo que se muestra.

## Límites de seguridad y privacidad

- La fixture y sus respuestas son sintéticas y locales; las pruebas se ejecutan sin egress externo.
- No ejecutar formularios reales, altas, pagos ni acciones destructivas.
- Una expiración o pérdida de lease, cancelación, fallo de captura, Luna o validación no puede publicar un informe parcial ni conservar recursos del capturador.
- No cambiar contratos, rutas, autenticación, datos ni pruebas de auditoría privada; no cambiar certificación ni scheduler.
- Conservar informes e históricos públicos actuales. Esta feature no cambia su retención ni la de datos brutos.

## Criterios de aceptación

1. Con la opción V2 apagada, no se crea ni ejecuta el loop público; los loops privados y de catálogo siguen iniciando y cerrando como antes.
2. Un trabajo sintético recorre claim, heartbeat/progreso, captura, análisis, ensamblado y persistencia en PostgreSQL aislado.
3. La publicación C4 es atómica, está ligada al lease y conserva los mismos IDs correlacionados de análisis, run y reporte.
4. Tras publicar, la API GET V2 devuelve el agregado persistido y `/app/v2/` muestra el mismo dominio, estado, fechas y nota cuando proceda.
5. Se prueban pérdida/expiración de lease y cancelación: no dejan un informe publicado y ejecutan la limpieza del LAB.
6. La prueba integrada usa solo la URL local de la fixture y confirma ausencia de egress; no almacena tráfico bruto.
7. Las pruebas de regresión privadas cubren runtime, transporte/autorización y `ScanJobProcessor`. Los tests unitarios del nuevo loop no sustituyen esa barrera ni la integración vertical.

## Validación

Definir primero tests de contrato para loop, store y processor. Ejecutar módulos independientes una vez dentro del bloque y, después, una sola prueba de integración que siga el recorrido completo hasta la vista. Usar el runner PostgreSQL aislado aprobado en `AGENTS.md`; sus suites de aprovisionamiento deben ejecutarse separadas. No usar CI para descubrir fallos de integración que se puedan reproducir localmente.
