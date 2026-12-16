# Hallazgo de página no disponible (404) en auditorías V2

## Qué significa

Un informe V2 puede señalar que la dirección pedida devuelve un error 404 terminal, es decir, que no se encuentra la página aunque la dirección se haya admitido para el análisis. Es un **hallazgo técnico**: describe un fallo de disponibilidad. No es una infracción legal, no prueba que el sitio actúe de mala fe y no acredita un intento de indexación.

El hallazgo solo se publica si el informe puede vincular el 404 con la dirección admitida y con la navegación inicial medida. Un 404 de otro recurso, una respuesta posterior a una redirección, una respuesta fallida o una evidencia que no coincide con el mismo análisis no producen el hallazgo.

## Cómo se comprueba

La validación causal la aplica el núcleo compartido, que recalcula el hallazgo desde las mediciones. Los almacenes que publican informes V2 usan esa validación y no aceptan una validación proporcionada por quien llama. Además, el validador no sigue enlaces ni hace peticiones de red.

## Estado

- La regla está implementada en el núcleo y versionada en el catálogo `public-audit-fact-grouping-v1`.
- **Ningún informe V2 de producción la incluye hoy**: el procesador de red no mide la respuesta de la dirección pedida como 404, así que el agregado no genera este hallazgo. Ver [procesador determinista](public-audit-v2-deterministic-processor.md).
