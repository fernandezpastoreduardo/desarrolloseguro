# Presentador del resumen de auditoría interna

> **Sustituido (2026-12-26, decisión del usuario):** lo público muestra solo día y resultado global, sin criterios ni
> diagnóstico. Manda [`public-audit-v2-private-review.md`](public-audit-v2-private-review.md), sección «V1».
> Lo que sigue describe la presentación anterior.

## Objetivo

Extraer de `public-scan-portal.tsx` el componente que presenta el resumen interno
de Grumphya, junto con el catálogo de textos legibles y sus grupos. El módulo
queda aislado para poder probar su presentación sin montar el portal completo.

## Alcance

- Mantener la interfaz `InternalAuditSummary({ summary, state })` con los mismos
  tipos de entrada ya usados por el portal.
- Mover el JSX, las etiquetas y descripciones, y la agrupación de los 14
  criterios a un módulo de presentación propio.
- Mantener el formato de fecha existente, las clases SCSS y los atributos de
  accesibilidad actuales.
- Mantener el uso exclusivo en el informe de `grumphya.com`.
- Añadir pruebas directas del módulo para los estados `running`, `review` y
  `complete`, los 14 criterios y sus cuatro estados (`pass`, `fail`, `unknown`,
  `not_applicable`). Conservar las pruebas del portal como cobertura integrada.

## Fuera de alcance

- No cambiar la ejecución, configuración, transporte, persistencia o vigencia de
  la auditoría interna.
- No cambiar criterios, estados, textos, grupos, políticas, puntuaciones, sellos
  ni la regla que muestra resultados previos.
- No cambiar las rutas API, los contratos públicos ni la presentación visual.
- No agregar dependencias.

## Criterios de aceptación

1. El portal muestra exactamente el mismo resumen y contenido que antes para
   cada estado y criterio.
2. `running` mantiene `aria-busy="true"` y un único indicador de progreso; los
   criterios conservan los estados del resumen recibido, igual que antes de la
   extracción. Los criterios desconocidos se presentan como pendientes durante
   la actualización.
3. `review` mantiene los 14 criterios como desconocidos y el mensaje vigente de
   revisión; `complete` conserva cada estado recibido y la fecha disponible.
4. Las pruebas propias del presentador verifican estructura, mensajes y
   accesibilidad, y las pruebas existentes del portal siguen cubriendo su
   integración y la restricción a Grumphya.
5. No hay cambios en notas, conclusiones, reglas ni datos de auditoría.

## Verificación

Ejecutar primero las pruebas del presentador y del portal. Antes de publicar,
ejecutar la suite local de calidad, contratos, integración y recorrido completo
que exija el plan de estabilización; el CI y su deploy deben permanecer
separados, y durante P4 el deploy se mantiene omitido.
