# Presentador del historial de informes públicos

## Alcance

Extraer el bloque de historial de informes públicos del portal a un componente
React independiente. El módulo recibe el historial ya cargado y el identificador
del informe actual; solo presenta esos datos.

## Comportamiento que debe conservarse

- No renderizar el bloque cuando el historial está vacío.
- Mostrar el encabezado, recuento singular/plural y la explicación de comparabilidad
  con el texto vigente.
- Mostrar cada informe en el orden recibido, resaltando el informe actual.
- Enlazar a `?report=<id>` codificando el identificador como componente de URL.
- Formatear las fechas en español de España, zona `Europe/Madrid`, con fecha y hora;
  las fechas inválidas muestran «Fecha no disponible».
- Conservar las etiquetas vigentes del resultado global, puntuación de Ética y
  veredicto.

## Límites

- El presentador no realiza peticiones ni ordena, filtra o modifica el historial.
- No cambia contratos HTTP, persistencia, criterios, puntuaciones, textos de
  evaluación, navegación, estilos ni el límite de historial.
- La función compartida de formato de fecha se extrae a un módulo sin React y
  conserva exactamente el formato actual; no se duplicará en otro presentador.
- No se añaden dependencias.

## Criterios de aceptación

1. Pruebas directas cubren historial vacío, uno y varios informes, singular/plural,
   enlace codificado, resaltado del informe actual, puntuación y veredicto.
2. Pruebas directas del formateador cubren fecha válida y valor inválido.
3. La suite de portal confirma la posición y contenido integrado sin regresiones.
4. La salida renderizada es equivalente a `main` antes de la extracción.
5. El cambio no altera informes, criterios, estados ni texto legal o de producto.
6. La verificación local completa incluye los gates estáticos, pruebas, E2E,
   auditoría de dependencias, PostgreSQL, laboratorio, Lighthouse y Sonar que
   correspondan antes de push.
