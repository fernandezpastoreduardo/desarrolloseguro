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

## DNS y certificado del host final (auditoría V2, 2026-12-25)

Cuando las sondas HTTP y de cabeceras siguen el salto hasta otro host del mismo sitio, la etapa de red mide además el DNS y
el certificado de ese host con una segunda ejecución del transporte aislado (mismo DNS fijado, validación TLS y política de
egress que el pedido). Sin ella, `DS-DNS-01` y `DS-TLS-01` quedan sin observar, porque exigen evidencia del destino. La
evidencia del nombre pedido se conserva; la del destino se añade con su hostname. Las versiones TLS obsoletas del destino no
se publican en esta versión. Si la segunda ejecución falla, el análisis sigue y los dos controles quedan sin observar.

## Cuándo quedan sin observar DNS y certificado

- Las sondas TLS no siguen redirecciones: el certificado se ve en la primera respuesta. Antes, una portada que redirigía a
  otra ruta (`/es/`) hacía fallar la sonda con `redirect_path_not_allowlisted`.
- La observación del nombre pedido no depende de la sonda HTTP: si esta no deja respuesta utilizable (redirección a otra
  ruta o sitio, demasiados saltos, plazo, fallo, final en HTTP o 5xx sin confirmar), DNS y certificado medidos cuentan.
- Siguen sin observar: DNS sin resolver, sin direcciones, fuera de plazo o con direcciones públicas y privadas mezcladas;
  TLS sin conexión, sin acuerdo de versión, con la petición fallida o con un certificado que falla sin causa diagnosticada;
  y, con un salto seguido, el destino sin medir.

