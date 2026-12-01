# Lote P4 · presentación de Privacidad y controles de proveedores

## Alcance

Dos extracciones con contratos distintos, sin cambiar el informe:

1. `public-scan-portal.tsx` deja de decidir etiquetas, estados visuales y textos
   de evidencia de los criterios de Privacidad. Un presentador puro recibe el
   `PrivacyAssessment`/evidencia y devuelve las mismas cadenas y estados que hoy.
   React conserva el ensamblado y los elementos visuales.
2. `privacy-browser-observer.ts` delega la interacción con controles individuales
   de proveedores a un módulo Worker propio. El módulo puede navegar Chromium,
   inspeccionar y cambiar interruptores dentro de los permisos existentes; la
   fachada conserva la secuencia del informe, el gate de requests, el ledger y
   la composición de observaciones.

## Invariantes del presentador de Privacidad

- Mantener `privacy-v1` y versiones posteriores con su tratamiento actual de
  `not_applicable`; «Seguro · sin cookies no técnicas» solo aparece si el
  inventario inicial está completo, observa cero cookies y aceptación/rechazo
  están marcados `not_applicable`, con el criterio inicial evaluado y sin
  hallazgos confirmados ni desconocidos.
- Conservar literalmente las etiquetas, textos, orden de precedencia, ejemplos,
  formatos numéricos y frases de insuficiencia actuales.
- Mostrar `assessment.score` y los pesos/cobertura ya calculados; el presentador
  no recalcula notas, pesos ni resultados.
- No evaluar leyes, atribución, pesos, notas, resultados ni datos observados. No
  alterar el contenido de evidencia legal ni ocultar sus fuentes.

## Invariantes de controles de proveedores

- Conservar parámetros y perfil de Chromium, límites por proveedor, tiempos de
  espera, reglas de abrir preferencias, aceptar, apagar interruptores y guardar.
- La lista de proveedores se deduplica manteniendo el orden de
  `PRIVACY_KNOWLEDGE_RULES`; la ejecución de candidatos sigue siendo secuencial y
  limitada a `min(individualProviders, contexts - 4)` para reservar contextos a
  los demás flujos.
- Conservar el permiso de escritura temporal del request gate; nunca abrir una
  ruta de red distinta, ni retener valores de cookie o almacenamiento.
- Mantener intactos el inventario de baseline, comparación de cookies/hosts,
  `disabled` y persistencia tras recargar, contadores, estados `unknown`/
  `partial`/`complete`, límites y forma de evidencia.
- Ante aborto, exceso de presupuesto, controles ambiguos, navegación fallida,
  cookies incompletas o rechazo técnico, conservar los resultados actuales; no
  convertir incertidumbre en éxito ni en incumplimiento.

## Criterios de aceptación

- Cada presentador puro tiene pruebas directas que fijan estados, límites y
  cadenas; la suite del portal verifica la integración.
- Las pruebas directas del módulo de proveedor comprueban acciones, límites,
  persistencia, aborto y casos desconocidos; la suite del observer y LAB-04
  verifican la fachada y el recorrido hasta el informe guardado y presentado.
- Revisión independiente de equivalencia; `ci:verify quality`, PostgreSQL,
  auditoría de dependencias, Playwright, LAB-01, LAB-04, Lighthouse y Sonar pasan
  localmente antes del push. El análisis Trivy se valida en CI.
- No cambian criterios, textos legales salvo conservación literal, estados,
  puntuaciones, evidencia, contratos ni payloads públicos. No hay deploy durante
  P4.
