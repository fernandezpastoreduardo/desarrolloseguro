# Proyección de mediciones deterministas

El Worker transforma los hechos deterministas validados y los eventos de navegación disponibles en mediciones tipadas para DNS, TLS, HTTP y cabeceras. Esta transformación no realiza conexiones, no consulta servicios de IA y no asigna nota.

Las mediciones conservan los tiempos y la fase de origen. Cuando una fuente o un checkpoint está incompleto, el resultado queda como desconocido e incluye la causa disponible; no se fabrican resultados. DNS y TLS solo se consideran completos cuando hay evidencia para cada host solicitado en ese checkpoint (incluidos los hosts de subrecursos; TLS solo para HTTPS). Un destino de redirección se incluye si la captura demuestra que se siguió. Una respuesta HTTP 404 se conserva como respuesta observada para que las reglas de producto la evalúen después.

La implementación valida la salida con el parser estricto de Core. La captura de correlaciones CDP sanitizadas para navegaciones está especificada por separado en `agentic-guidelines/desarrollo-seguro/public-audit-navigation-facts-v2.md` y no se cambia desde este proyector.
