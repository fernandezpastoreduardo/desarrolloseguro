# Medidas técnicas de auditorías públicas

Core valida y transporta las medidas técnicas generadas durante una captura
pública. El DTO conserva por separado DNS, TLS, HTTP y cabeceras; no convierte
esos datos en hallazgos, infracciones, gravedad ni penalizaciones.

El parser recibe tres elementos correlacionados: las medidas saneadas, los
hechos V2 de captura y los eventos de navegación. Comprueba la versión y las
claves exactas, los tipos y límites, las horas dentro del intervalo del Run,
las referencias UUID y la correspondencia de cada fila con un hecho de
captura o evento de navegación de la misma fase, rama, checkpoint y host.
También valida que cada observación enlace evidencia del mismo control y fase.
La fase interna `after_withdrawal` se publica como `withdrawn`.

La captura puede contener hosts y secuencias diferentes por estado de
consentimiento. Las dos ramas del baseline `before_consent` deben aparecer en
cualquier observación marcada `observed`; las fases con varios checkpoints
requieren todos ellos. Las observaciones `unknown` y `failed` conservan la
causa allowlisted y no se interpretan como un fallo del dominio.

Un HTTP 404 de la URL solicitada se conserva como evidencia HTTP observada.
Puede apoyar una regla versionada de perjuicio de disponibilidad/calidad; por
sí solo no acredita una infracción legal, intención de engaño ni un enlace
interno roto. El piloto no rastrea enlaces del DOM.

No se incluyen URL completas, rutas, queries, fragmentos, direcciones IP,
payloads, cookies, valores de almacenamiento, cabeceras arbitrarias,
identificadores CDP ni texto libre del sitio o del modelo. Los hostnames se
canonizan y se rechazan las direcciones IP. Los informes históricos V1 y la
auditoría privada mantienen sus parsers y contratos propios.

Este parser comprueba la estructura y la procedencia directa de las medidas.
La composición RunV2 decide si existe la matriz de controles/fases requerida,
si la cobertura esencial permite publicar una nota y qué diagnóstico mostrar
cuando falte una observación. No crea una puntuación.
