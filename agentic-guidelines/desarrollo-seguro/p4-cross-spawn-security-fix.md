# P4 · actualización de `cross-spawn` con parche de seguridad

## Alcance

Actualizar la dependencia transitiva `cross-spawn` que usa ESLint desde 7.0.6 a
7.1.0, parche oficial para GHSA-ghv9-86vm-4v8m / CVE-2026-137199. No se añade
ninguna dependencia directa ni cambia el comportamiento de DesarrolloSeguro.

## Criterios de aceptación

- El lockfile resuelve `cross-spawn` a 7.1.0 en todos los consumidores.
- `pnpm audit --audit-level critical` y `pnpm audit --prod --audit-level high`
  pasan consultando el registro actual.
- Lint, typecheck y suites afectadas pasan; no se modifica código del producto.
- La nota de desarrollo registra el motivo, el alcance (herramienta de desarrollo)
  y la comprobación realizada.
- El cambio se agrupa en el lote P4 actual. No se hace deploy durante P4.
