# Contrato de informe público del portal

## Objetivo

Separar del componente React del portal la validación de las respuestas públicas
de la API. El módulo recibe valores no confiables, valida el contrato público y
devuelve tipos de dominio aptos para presentar. No hace solicitudes HTTP, no
renderiza interfaz y no evalúa ni recalcula resultados jurídicos o puntuaciones.

## Alcance de este slice

- Mover los tipos y validadores que describen informes públicos, estados,
  comprobaciones, historial, certificación, progreso y solicitud de análisis.
- Mover únicamente los parsers auxiliares requeridos por esos validadores.
- Actualizar el portal para importar el contrato desde un único módulo.
- Mantener idénticos los esquemas aceptados/rechazados, los mensajes visibles,
  los estados y el comportamiento HTTP existente.
- Mantener intactas la puntuación, los criterios legales, su evidencia y su
  presentación.

## Fuera de alcance

- Cambiar campos, límites, estados, compatibilidad histórica o reglas de
  validación.
- Extraer el controlador de HTTP/polling/retry, presentadores de categorías,
  estilos o código de otras vistas.
- Añadir dependencias, persistencia, telemetría o llamadas externas.

## Criterios de aceptación

1. El módulo de contrato puede probarse sin React ni DOM.
2. Pruebas unitarias cubren los valores válidos e inválidos de cada frontera
   extraída, incluyendo límites, campos opcionales e historial compatible.
3. La suite del portal confirma que los mismos informes, estados y errores se
   presentan igual antes y después de la extracción.
4. Se ejecuta el recorrido integrado local que consume una respuesta HTTP y
   presenta el informe terminal; no basta con pruebas unitarias del parser.
5. No se altera la evaluación, las puntuaciones ni el contenido legal del
   informe.
6. La documentación humana se actualiza al cerrar el cambio y la idea sale de
   `wanna-bes.md` solo si constaba allí.
