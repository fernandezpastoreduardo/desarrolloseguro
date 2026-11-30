# Presentador de niveles de evaluación

## Alcance

Extraer la sección gráfica `BetaEvaluationCharts` y su gráfico individual del
portal a un módulo presentador en `web/src/public-scan-portal/`. Recibe los
criterios ya proyectados por el portal y presenta los mismos conteos.

## Comportamiento que debe conservarse

- Contar exactamente los estados actuales `pass`, `fail` y `unknown`; mantener los
  tres títulos, textos, porcentajes y detalles existentes.
- Mantener el texto explicativo, las etiquetas accesibles, SVG, clases CSS,
  atributos `data-level`/`data-visible` y la animación del hook compartido.
- Conservar el denominador basado en el total de criterios recibidos; si es cero,
  mostrar porcentajes cero como ahora.
- El portal conserva los criterios, su evaluación legal y cualquier cálculo de
  puntuaciones. El presentador solo agrupa el estado recibido para mostrarlo.

## Exclusiones

No cambiar significado, títulos, textos, estados, criterios, puntuaciones,
conclusiones, clasificación de incumplimientos ni comportamiento de la animación.
No añadir una categoría `No aplica` ni alterar cómo se evalúa. No añadir
dependencias.

## Criterios de aceptación

1. Pruebas directas cubren todos los estados actuales, el denominador vacío,
   porcentajes, contenido accesible y estructura de los tres gráficos.
2. Las pruebas integradas del portal conservan los conteos y textos visibles del
   informe.
3. Pasan los gates locales de calidad y navegador aplicables; ningún resultado del
   informe cambia.
