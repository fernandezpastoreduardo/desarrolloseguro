# Evaluación determinista pública V2

El adapter de evaluación del Worker compone una única regla de Core ya
aprobada: una URL solicitada cuya respuesta documental terminal es HTTP 404,
con evidencia completa y correlacionada con la admisión. La regla sigue
redirecciones HTTP y valida el resultado terminal. Si una o ambas ramas de
consentimiento terminan en 404, el informe contiene un solo finding y un solo
grupo causal con las referencias de evidencia de esas ramas; la rúbrica aplica
una penalización, no una por rama.

Una respuesta 404 no acreditada, una redirección sin evidencia del destino
terminal y respuestas diferentes de 404 no producen ese finding. Los fallos
del auditor y observaciones incompletas tampoco se transforman en perjuicio.
Si una observación esencial de la ejecución está incompleta, la rúbrica
conserva los hallazgos que sí estén acreditados pero no publica una cifra.

Este adapter no interpreta DNS, TLS o cabeceras; no infiere empresas,
jurisdicciones, incumplimientos legales ni intención de manipular indexación.
Tampoco inspecciona enlaces del DOM. No produce fuentes ni consecuencias
legales. La regla es una evaluación técnica de disponibilidad y no una
certificación.

La implementación es una pieza pura inyectable en el Processor V2. Aún no está
conectada a un capturador Chromium real, al Worker loop, a C4 ni a la API; las
pruebas del adapter no demuestran observación ni publicación en producción.
