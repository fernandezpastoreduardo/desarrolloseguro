# Lote P4: presentadores del resumen del informe

## Propósito

Reducir la concentración de `public-scan-portal.tsx` moviendo tres bloques de
presentación del informe a módulos pequeños con límites claros. Es una refactorización
sin cambios funcionales: no cambia evaluación, evidencia, textos, puntuaciones, estados,
acceso público, estilos ni contratos.

## Alcance

1. **Estado de certificación**: extraer su presentación, sin que el componente decida
   qué hostnames tienen certificación.
2. **Resumen de privacidad**: extraer la sección que presenta la puntuación y los
   datos observados de privacidad y compone el inventario por fases existente.
3. **Lectura y metadatos**: extraer veredicto, historial, fechas, alcance observado,
   limitación del informe y explicación de la nota global.

Los módulos reciben datos del informe y los presentan. No contienen reglas legales,
políticas, puntuación ni lógica de adquisición. El ensamblador mantiene el orden actual
de secciones y pasa los mismos valores. La autorización por hostname permanece en el
ensamblador.

## Fuera de alcance

- No cambiar `PublicReport`, `PublicCheck`, respuestas de API, persistencia o SQL.
- No alterar el contenido público, sus traducciones, marcado accesible o clases CSS.
- No mover ni volver a interpretar evidencia legal, cookies, cumplimiento, perfil de
  cliente o puntuaciones.
- No tocar criterios, pesos, reglas, catálogos, fixtures externos ni configuración de
  producción.

## Criterios de aceptación

- Cada responsabilidad extraída puede probarse desde su módulo sin montar todo el
  portal.
- Las pruebas del portal conservan los mismos textos, orden, etiquetas, valores,
  enlaces, `aria-*` y clases que cubren actualmente.
- La certificación solo se presenta cuando el ensamblador la proporciona; conserva
  etiquetas, textos, fechas y orden.
- El resumen de privacidad conserva etiquetas y presentación del inventario sin
  recalcular su evaluación.
- Fechas, veredicto, historial, alcance y explicación de lectura conservan valores y
  orden; no aparece contenido duplicado ni desaparece cuando falta algún dato opcional.
- Ningún evaluador, contrato, política, API, migración, persistencia o stylesheet cambia.
- Un lote final ejecuta una sola vez los gates de calidad, PostgreSQL, E2E/Lighthouse,
  LAB-01/LAB-04, Sonar y Trivy antes del push. Durante el lote se ejecutan pruebas
  enfocadas por módulo; cambios SQL/esquema, de existir, activarían además PostgreSQL
  de inmediato. El deploy queda fuera de P4.

## Verificación de equivalencia

Comparar el árbol DOM visible de los casos existentes de Grumphya, TalentoyPersonas y
dominio genérico mediante las pruebas del portal y del laboratorio. La extracción se
acepta solo si las salidas y estados públicos permanecen iguales.
