# Disponibilidad de la URL solicitada

La regla `requested_url_final_http_404_v1` registra un único hallazgo técnico
moderado cuando una navegación basal termina con una respuesta HTTP 404. La
afirmación se limita a que el recurso solicitado no estuvo disponible durante
la observación. No atribuye una infracción legal, engaño, intención de SEO ni
problemas en enlaces internos.

El evaluador recibe el RunV2 ya validado y un contexto de confianza del host:
el `requestId`, la URL canónica admitida y la URL exacta que el puente de
captura abrió en cada rama basal. Comprueba que las ramas abrieron el mismo
objetivo y que el hostname coincide con el Run. La URL completa se usa solo en
memoria para esta correlación; el hallazgo contiene referencias de evidencia,
nunca el path, la query ni la URL.

Sin transiciones, se evalúa el estado y la hora de la respuesta del documento
solicitado. Si hubo transiciones, se evalúa únicamente la de mayor secuencia:
el estado final de destino HTTP o la respuesta de la última navegación de
documento. Si falta el estado o la hora terminal, no se acredita el hallazgo.
Una respuesta HTTP 404 anterior seguida de otra navegación observada no cuenta
como estado final.

Un 404 en cualquiera de las ramas basales acredita el hallazgo; si ambas ramas
terminan en 404, sus evidencias se reúnen en el mismo finding y no generan una
segunda penalización. El resultado usa exclusivamente referencias a evidencia
HTTP directa. Si no puede correlacionarse evidencia HTTP suficiente, no se
acredita.

El evaluador no recorre enlaces de la página. El rastreo de enlaces internos
permanece aplazado.
