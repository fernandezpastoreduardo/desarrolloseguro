# Navegaciones observadas en auditorías públicas

El contrato `public-audit-navigation-events-v1` conserva por separado cada
intento de documento principal, sus redirects HTTP y sus navegaciones de
documento posteriores. Los hechos incluyen rama, fase, checkpoint, host y
esquema, status HTTP y hora UTC. No incluyen URLs completas, paths, queries,
fragmentos ni identificadores internos de Chromium.

El parser Core valida claves exactas, UUIDv4, límites de 400 elementos,
atribución permitida, fechas dentro del intervalo de la ejecución y continuidad
de host/esquema al unir las transiciones por secuencia. Solo los status 300–399
son redirects; una navegación posterior se registra separadamente y mantiene
su iniciador categórico. Un status 404 observado se conserva como respuesta
HTTP, no como fallo interno del auditor.

Las dos ramas deben conservar su baseline `before_consent:initial`. Los
checkpoints posteriores permitidos dependen de la rama. Los parsers v1
continúan disponibles sin reinterpretación. Esta versión no rastrea enlaces ni
afirma intención o indexación a partir de un 404 o una navegación JavaScript.
