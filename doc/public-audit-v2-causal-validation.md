# Validación causal de disponibilidad en auditorías V2

Core valida el hallazgo `requested_url_unavailable_404` solo cuando el informe puede vincular el resultado HTTP 404 terminal con la URL admitida y con evidencia determinista de la navegación inicial. También comprueba la correlación entre el run, el request ID, las ramas de rechazo y aceptación/retiro, la cadena de redirecciones y la evidencia publicada.

Un 404 de otro recurso, una navegación posterior, una respuesta fallida, un estado distinto de 404 o evidencia sin correlación no acreditan esta regla. El hallazgo queda clasificado como técnico; por sí solo no demuestra incumplimiento legal, cebo de indexación ni intención del sitio. El validador no rastrea enlaces ni hace peticiones de red.

La regla pertenece al catálogo versionado `public-audit-fact-grouping-v1`. Los stores que publican informes V2 obtienen el validador de Core; el llamador no puede aportar una función permisiva. La capacidad no activa solicitudes públicas hasta que el Worker V2 complete el recorrido especificado para la persistencia.
