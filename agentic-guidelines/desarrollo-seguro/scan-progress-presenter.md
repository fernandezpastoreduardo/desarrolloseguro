# Presentador del progreso de análisis

## Alcance

Extraer el componente visual `ScanProgress` del portal a un módulo presentador
independiente en `web/src/public-scan-portal/`. El portal conserva la decisión de
qué fase está activa y solo entrega `submitting`, `queued` o `running`.

## Comportamiento que debe conservarse

- Mantener literalmente los tres textos actuales para registro, cola y análisis.
- Mantener las clases CSS, `role="progressbar"`, `aria-label`, `aria-valuetext`,
  `aria-busy` y `data-phase` existentes.
- Mostrar el indicador animado en las tres fases y la barra únicamente en cola y
  análisis.
- No representar un porcentaje numérico: la interfaz actual no conoce progreso
  cuantitativo.

## Exclusiones

No cambiar estados del trabajo, temporización, polling, textos, estilos, reglas de
reintento, contrato HTTP ni presentación de resultados. No alterar ningún criterio,
conclusión o puntuación del informe. No añadir dependencias.

## Criterios de aceptación

1. Pruebas directas cubren las tres fases, texto accesible, atributos y presencia
   de los elementos animados correspondientes.
2. Las pruebas integradas del portal mantienen el estado visual y el texto actuales
   cuando se solicita, encola y ejecuta un análisis.
3. Pasan los gates locales de calidad y navegador aplicables; no cambia la salida
   funcional del informe.
