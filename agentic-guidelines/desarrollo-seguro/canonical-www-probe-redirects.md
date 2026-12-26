# Redirecciones canónicas `www` en análisis públicos

## Alcance

Las sondas HTTP y HTTPS de los análisis públicos deben seguir una redirección
entre el hostname solicitado y su único alias literal con prefijo `www.`. Esto
permite medir la página canónica, en lugar de puntuar la respuesta de redirección
como si fuera el contenido del sitio. El cambio no fusiona la identidad, el
historial ni la caché de otros hostnames; la resolución de alias de informes
existente para Grumphya conserva sus reglas propias.

## Límites y comportamiento

- Se permite solo el par exacto `example.test` / `www.example.test`; no se
  infiere un dominio registrable, no se siguen subdominios arbitrarios y no se
  permite otro hostname, esquema, puerto o credencial.
- Esta regla es genérica para cada hostname válido que se audita. La evidencia
  de HTTP→HTTPS y de canonicalización se genera, valida y publica para ese
  hostname y su alias literal `www.`; el scanner no reserva esa capacidad para
  Grumphya. La ingesta contrasta cada hostname de evidencia con el hostname
  analizado y el mismo par exacto, y descarta cualquier evidencia externa.
- La validación de persistencia en PostgreSQL aplica el mismo contrato genérico:
  solo admite el hostname solicitado y su alias `www.` literal para los campos
  de redirección. No debe contener excepciones por dominios de cliente. Valida
  también el sentido del par, la ruta solicitada, el estado HTTP y que solo un
  301/308 permita publicar el hostname canónico.
- Los redirects continúan sujetos a los límites de saltos, tiempo, DNS fijado,
  validación TLS, rutas permitidas y política de egress del scanner.
- Las sondas pueden seguir códigos HTTP de redirección ya admitidos; solo una
  redirección permanente 301/308 entre el par exacto conserva la condición
  existente para declarar hostname canónico en los informes de Grumphya.
- Ética, privacidad estática, rastreadores y rendimiento usan las señales de la
  página HTML final alcanzada dentro de ese par. Si no se puede leer la página
  final, el control permanece sin evaluar con su evidencia de error; no se
  puntúa el cuerpo HTML de un 301 como la página auditada.
- El navegador aislado y las comprobaciones legales existentes conservan sus
  fases y evidencia. Este cambio no altera sus reglas ni afirma que una petición
  bloqueada se haya transmitido.

## Criterios de aceptación

1. Un 301/308 de `example.test` a `www.example.test` y en sentido inverso lleva
   las sondas permitidas al recurso final con el mismo path autorizado.
2. No se siguen redirects a otro hostname, a puertos distintos de 443, a HTTP,
   ni a rutas fuera del alcance.
3. La respuesta final HTML permite producir evidencias estáticas de privacidad,
   rastreadores y rendimiento; la respuesta del redirect por sí sola no genera
   contadores de contenido del sitio.
4. Las reglas existentes de identidad del informe Grumphya permanecen sin
   cambios.
5. Las pruebas cubren aliases en ambos sentidos, redirects no permanentes
   permitidos para observación, rechazos de destinos ajenos y el flujo HTTP a
   HTTPS con alias.
6. La versión del scanner se incrementa para distinguir estas mediciones de
   los informes anteriores que puntuaron la respuesta del redirect.
7. La integración PostgreSQL persiste evidencia exacta `www` en ambos sentidos
   para un hostname sintético y rechaza un tercer hostname, sin excepciones
   específicas para dominios de cliente.

## DNS y certificado del host de destino (auditoría V2, 2026-12-26)

Decisión del usuario, con el dictamen 26-27-28 §26.5: cuando el nombre pedido redirige a su variante con o sin `www`, el
DNS y el certificado se miden también en ese destino, que es el que usa la persona, y el informe dice qué direcciones se
midieron. Solo ese par: ni otros subdominios ni terceros.

- **Cuándo.** Las sondas HTTP y de cabeceras siguieron el salto hasta la variante; o no llegaron (p. ej. `apex` →
  `www/es/`) y la primera respuesta del nombre pedido, con TLS válido, redirige por HTTPS y puerto 443 a la variante. La
  sonda TLS anota solo un booleano (`redirectsToWwwAlias`), nunca la URL. Si la sonda HTTP terminó en un tercer nombre, o la
  portada respondió 2xx en el nombre pedido (solo redirige `HEAD`), no se mide.
- **Seguridad de la segunda sonda.** El destino se deriva del nombre pedido (añadir o quitar `www.`), no se copia de la
  respuesta; pasa la misma normalización y usa el mismo ejecutor aislado, con el mismo DNS fijado, validación TLS y política
  de egress.
- **Hechos.** Se conservan los dos nombres. Las versiones TLS obsoletas del destino no se publican en esta versión.
- **Fallo.** Si el DNS o el certificado del destino no se pueden medir, ese control queda sin observar con la causa del
  destino (nunca se da por comprobado con el del nombre pedido) y lo medido del nombre pedido se conserva. El TLS del
  destino queda como fila sin resultado (todo desconocido): el informe dice qué no se pudo comprobar en esa dirección y
  la dimensión de seguridad no da el certificado por válido (un fallo acreditado del otro nombre sí se mantiene).
- **Otros saltos.** Con salto a otro subdominio, el destino no se mide: los dos controles son los del nombre pedido y el
  informe dice que esa fue la dirección medida. Con salto a otro sitio tampoco se mide el destino y, si las sondas
  siguieron el salto, los dos controles quedan sin observar, como hasta ahora.
- **Lectura.** La web deriva las direcciones de la evidencia publicada: el contrato no cambia y los informes guardados
  muestran la que se midió.

## Cuándo quedan sin observar DNS y certificado

- Las sondas TLS no siguen redirecciones: el certificado se ve en la primera respuesta. Antes, una portada que redirigía a
  otra ruta (`/es/`) hacía fallar la sonda con `redirect_path_not_allowlisted`.
- La observación del nombre pedido no depende de la sonda HTTP: si esta no deja respuesta utilizable (redirección a otra
  ruta o sitio, demasiados saltos, plazo, fallo, final en HTTP o 5xx sin confirmar), DNS y certificado medidos cuentan.
- Siguen sin observar: DNS sin resolver, sin direcciones, fuera de plazo o con direcciones públicas y privadas mezcladas;
  TLS sin conexión, sin acuerdo de versión, con la petición fallida o con un certificado que falla sin causa diagnosticada;
  y, con salto a `www`/apex, el destino sin medir.

