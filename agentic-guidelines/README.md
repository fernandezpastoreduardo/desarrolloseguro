# Guías para agentes

Lee primero [`../AGENTS.md`](../AGENTS.md): contiene el proceso obligatorio, los límites de actuación y las reglas de prevalencia para el reinicio del proyecto.

## Fuente de verdad

- El plan de estabilización del 27-11-2026 está en [`desarrollo-seguro/stabilization-and-modularization-plan.md`](desarrollo-seguro/stabilization-and-modularization-plan.md). P0 y P1 están aprobadas; consulta allí el estado y los límites de cada paquete antes de trabajar.
- La extracción del contrato de respuestas del portal está definida en [`desarrollo-seguro/public-report-contract-module.md`](desarrollo-seguro/public-report-contract-module.md); se mantienen el esquema y el comportamiento previos.

- La filosofía transversal vigente para infracciones legales acreditadas y sus consecuencias económicas está en [`legal-evidence-and-sanctions.md`](legal-evidence-and-sanctions.md). Prevalece sobre la terminología y los límites de las especificaciones técnicas históricas cuando el producto nuevo defina sus hallazgos legales.
- Las reglas transversales para identificar, aislar, conservar y limpiar recursos Docker están en [`docker-resource-lifecycle.md`](docker-resource-lifecycle.md). Se aplican a desarrollo, worktrees, pruebas, CI y operación, y preservan siempre los recursos cuya pertenencia o ciclo de vida no esté verificado.
- El rediseño visual de todo el sitio («escáner vivo», oscuro por defecto con tema claro seleccionable) se planifica en [`desarrollo-seguro/site-redesign-escaner-vivo.md`](desarrollo-seguro/site-redesign-escaner-vivo.md); se ejecuta tarea a tarea.
- Las features nuevas se definen aquí antes de implementar cualquier código.
- Cada definición debe precisar propósito, alcance, exclusiones, comportamiento, privacidad, seguridad y criterios de aceptación; pregunta al usuario por lo que no esté definido.
- Las guías y especificaciones existentes bajo `desarrollo-seguro/` describen la implementación anterior. Son material histórico que se puede consultar para entenderla, pero no son requisitos ni restricciones para la nueva arquitectura.
- `doc/` se mantiene para explicar a personas el producto y sus procedimientos. Al finalizar una feature se actualiza allí la documentación del comportamiento nuevo.
- `wanna-bes.md` solo registra elementos que el usuario haya aplazado expresamente; se limpia cuando se implementan.

No conviertas descripciones de código existente, decisiones antiguas o supuestos del agente en requisitos del producto nuevo. Si hace falta decidirlos, incorpóralos a la toma de requisitos.
