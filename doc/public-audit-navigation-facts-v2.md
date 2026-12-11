# Captura de hechos de navegación V2

El Worker dispone de un capturador CDP aislado que conserva la navegación principal de Chromium como hechos sanitizados. Distingue la solicitud inicial, redirecciones HTTP seguidas y nuevas navegaciones del documento, y registra host, scheme, status, iniciador categorizado, secuencias enlazadas y tiempos.

La correlación usa `requestId`, `frameId` y `loaderId` solo mientras procesa los eventos en memoria. El DTO no incluye esos IDs, URL, path, query, contenido de respuestas ni datos de subrecursos. Las solicitudes de documentos en un frame distinto del principal se excluyen. Si el primer host no coincide con el solicitado, faltan respuestas o la cadena no puede correlacionarse, la cobertura queda incompleta con causa explícita.

Este módulo V2 es una frontera nueva y no modifica el productor ni el transporte V1. La integración con el pipeline de informes requiere el agregador de atribuciones/checkpoints y el proyector de NavigationEvents V1; hasta entonces no se publica desde API.
