# Processor público V2

`createPublicAuditProcessorV2` coordina los puertos de una auditoría pública
V2 en memoria. Valida la claim, genera IDs correlacionados, fija el deadline,
ejecuta admisión, captura, composición inicial de Run, análisis Luna, evaluación
determinista, composición final y Report, y solicita limpieza antes de devolver
un resultado al loop.

El Processor no hace I/O ni crea por sí mismo el runtime. Admisión, captura,
proyección/ensamblaje, evaluación, Luna, Report y limpieza se inyectan mediante
puertos exactos. Los errores se reducen a etapas y códigos allowlisted; no se
devuelven mensajes de red, páginas o adapters. Una cancelación conserva la
etapa activa y una limpieza fallida impide devolver un agregado publicable.

La captura debe producir el bundle V2 con la identidad de la claim. La
evaluación determinista es obligatoria: el Processor no inventa findings ni
acepta que esa evaluación reemplace los advisories de Luna. Luna aporta
advisories no puntuables. Los IDs de análisis, Run, request y Report deben
permanecer correlacionados hasta la composición del informe.

## Estado y límites

Esta entrega solo implementa y prueba el coordinador puro. No está conectado al
Worker loop ni a C4; tampoco incluye la admisión real, productor determinista,
captura Chromium, fuentes, runtime aislado o cleanup de recursos reales. Por
tanto, no procesa análisis en producción ni es un fallback para auditorías
legacy. El entrypoint público permanece deshabilitado hasta que esas
composiciones y las puertas de integración/LAB estén verificadas.

La validación de este incremento incluye el contrato del Processor,
cancelación durante Luna, fallos saneados, limpieza, orden completo de puertos,
build, typecheck y lint del Worker. La suite Worker y sus contratos LAB se
ejecutaron localmente; esos resultados no sustituyen el smoke Chromium/Docker,
la integración con PostgreSQL/API, SonarQube, Lighthouse o el recorrido de
producción.
