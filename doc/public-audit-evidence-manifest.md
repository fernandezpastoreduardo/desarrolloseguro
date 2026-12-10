# Evidencia de auditorías públicas en el piloto

El piloto no guarda tráfico bruto. El futuro colector podrá procesar hasta 16
MiB de payload original por análisis, solo en memoria, durante la captura y la
generación del informe. Al agotarse el límite, se marca la cobertura como
incompleta; el auditor no publica una nota si falta una observación esencial.

El informe y su histórico conservan durante 90 días evidencia seleccionada y
saneada suficiente para explicar los hallazgos. No incluyen cuerpos originales,
valores de cookies, credenciales ni datos personales brutos. Luna recibe solo
la proyección estructurada y saneada prevista por su contrato.

El alcance de memoria y limpieza todavía debe probarse en el navegador y el
contenedor reales antes de activar la captura nueva. Los adaptadores existentes
de almacenamiento y purga no están conectados al recorrido de auditoría y no
deben usarse durante el piloto. La persistencia cifrada y el acceso auditado a
originales quedan aplazados para una fase posterior, con requisitos propios.

La implementación de la captura efímera y su recorrido completo siguen
pendientes. Este documento registra el comportamiento acordado, no afirma que
ya se haya desplegado o verificado en producción. La especificación operativa
está en
[`public-audit-ephemeral-evidence-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-ephemeral-evidence-v1.md).
