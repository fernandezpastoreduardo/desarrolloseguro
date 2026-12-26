# Política de privacidad y aviso inicial

## Propósito y alcance

DesarrolloSeguro.org publica una política de privacidad identificable y accesible
desde una página dedicada, además de un aviso modal de primera visita en la web
pública y en `/app/`. La política describe el tratamiento observado en el
despliegue actual; no promete prácticas o garantías que no estén configuradas.

## Identidad y contacto

- Responsable: Eduardo Fernández Pastor.
- Domicilio: Avenida de América 46, 4.º A, 50007 Zaragoza, España.
- Contacto: `contacto@desarrolloseguro.org`.
- No se ha designado delegado de protección de datos.

## Tratamientos que debe explicar la política

1. **Visita y uso del portal:** solicitudes HTTP(S) al servidor y registros de
   acceso. La configuración desplegada envía el access log de Nginx a stdout y
   Docker lo guarda con `json-file`, sin límites de tamaño ni rotación. El
   formato Nginx predeterminado puede incluir la dirección del proxy Caddy que
   conecta con Nginx, fecha, método y URI completa (incluida query), estado,
   referente y user-agent. Nginx no está configurado para sustituir esa
   dirección por la IP real del visitante. La política debe indicar que no
   existe un plazo automático ni rotación configurada para esos logs;
   permanecen hasta su borrado manual o la sustitución/eliminación del
   contenedor. No atribuirles una retención de una hora.
2. **Solicitud de auditoría:** el visitante entrega una URL HTTPS completa con
   ruta y query. La ruta y query quedan ligadas al informe público; el destino
   recibe solicitudes desde el VPS y sus recursos autorizados pueden ser
   contactados durante la auditoría. La query puede contener datos personales o
   secretos; la interfaz y la política deben advertir que no se incluyan.
3. **Informes:** el informe queda vigente para consulta/caché durante 60 minutos.
   Eso es caducidad de vigencia, no borrado físico. Conservación (literal del
   [dictamen 35](legal-dictamen-35.md), punto 1; decidido por el abogado,
   sustituye a la decisión previa):
   «Los informes públicos se conservan durante un máximo de 12 meses desde su publicación o hasta que sean sustituidos por una versión posterior, lo que ocurra antes. La evidencia técnica detallada se elimina a los 90 días. Después solo se conservan una explicación resumida, la fecha, el resultado y la huella digital del informe, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional.»
   Debe aclararse además: «La huella digital (hash) se conserva únicamente como referencia de integridad y no permite reconstruir la evidencia eliminada.» La política añade que la eliminación se
   ejecuta en un ciclo diario. Régimen implementado y límites en
   [`public-audit-report-retention-v1.md`](public-audit-report-retention-v1.md);
   la purga de inactividad de 30 días ya no borra informes de auditoría pública.
4. **Informes públicos:** el enlace por identificador público muestra el informe
   completo durante 90 días; después, solo el resumen, hasta 12 meses y mientras
   no haya sido sustituido. La caducidad a 60 minutos solo marca que el informe
   ya no está vigente para la consulta actual; no lo vuelve privado ni lo borra.
5. **Transparencia de servicios:** desarrolloseguro.org se somete al mismo
   informe público y auditoría que los dominios de clientes. Además, se publica
   el inventario interno versionado de los proveedores que alojan o procesan el
   servicio.
6. **Alojamiento y transferencias:** el registro de procesadores declara IONOS
   VPS para web, API y base de datos. El responsable confirma que el servicio
   configurado no transfiere datos de usuarios alojados fuera del EEE. La
   inspección de producción del 27-11-2026 confirma que API, worker y base de
   datos solo están conectados a redes Docker internas; el único contenedor
   conectado a la red pública de egress es `processor-auditor`, que hace las
   solicitudes propias de auditoría.
   Las auditorías sí pueden dirigir solicitudes al dominio introducido y a
   recursos externos, potencialmente fuera del EEE; son conexiones de la
   auditoría solicitada, separadas del alojamiento y del tratamiento de datos
   alojados.
7. **Aviso y tema:** no se usan cookies de terceros, publicidad o analítica.
   Sin elección previa, las páginas siguen `prefers-color-scheme` sin crear
   una cookie (D8 de `site-redesign-escaner-vivo.md`). Una elección
   explícita de tema crea `ds-theme` con valor `light` o `dark`, duración de un
   año (`Max-Age=31536000`), `Path=/` (la cookie antigua con
   `Path=/desarrollo-seguro` se expira al escribir), `SameSite=Lax` y
   `Secure` únicamente sobre HTTPS. Tras pulsar «Entendido», el aviso se
   recuerda mediante `ds-first-entry-notice-dismissed=1` durante un año, con
   `Path=/`, `SameSite=Lax` y `Secure` sobre HTTPS. No contiene datos personales
   o sensibles y se comparte entre las quince páginas estáticas y `/app/`.

## Comportamiento del aviso

- Se presenta en las quince páginas estáticas y `/app/` cuando no existe la
  cookie de reconocimiento; «Entendido» escribe el valor `1` por un año.
- Contiene el logotipo oficial, el texto «Solo usamos cookies propias técnicas:
  una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este
  aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan
  datos sensibles y no vendemos datos personales.», enlace directo a la política
  y el botón «Entendido».
- El cambio de tema se persiste solo tras una elección explícita y solo en las
  páginas estáticas. El tema inicial es claro y no crea una cookie. La cookie
  del tema usa `Path=/desarrollo-seguro`; la del aviso usa `Path=/` para que su
  estado cubra también `/app/`. Ambas duran un año y usan `SameSite=Lax` y
  `Secure` cuando la conexión es HTTPS.
- El enlace a la política permanece visible y operativo dentro del diálogo.
- Escape cierra el diálogo sin aceptar nada: equivale a no elegir, no escribe
  cookie ni almacenamiento y el aviso vuelve a aparecer en la siguiente visita
  o recarga. Solo «Entendido» crea la cookie de reconocimiento.
- Implementación accesible, teclado y móvil; no bloquea ni oculta contenido de
  fondo más allá del diálogo modal.
- CSS solo en SCSS; no se añade dependencia.

## Ruta, navegación y accesibilidad

- Nueva ruta pública: `/desarrollo-seguro/politica-de-privacidad.html`.
- La política es distinta de «Privacidad y alcance» (explicación metodológica).
- La ruta aparece en el pie de las páginas públicas y en el aviso inicial.
- El documento incluye identidad/contacto, finalidades, bases jurídicas
  aplicables, categorías de datos, destinatarios, transferencias, conservación,
  derechos y contacto de la AEPD, ausencia de DPD y referencia a la evaluación
  automatizada del sitio (no de idoneidad personal).

## Criterios de aceptación

- El texto identifica al responsable con los datos anteriores y no afirma que
  informes o logs desaparezcan a los 60 minutos.
- Se declara la vigencia/caché de informe de 60 minutos y que deja de estar
  vigente sin desaparecer del enlace público; la base de producción lo purga
  después de 90 días, en un ciclo diario posterior al umbral. Los logs se
  describen con su estado real de retención sin fijar plazo inexistente.
- El texto diferencia los procesadores declarados del destino de una auditoría
  y no afirma que la web nunca contacte servidores fuera del EEE.
- El responsable ha elegido interés legítimo (art. 6.1.f RGPD) para el
  tratamiento de auditorías e informes públicos de dominios ajenos y para
  seguridad operativa. La política describe expresamente esos intereses.
- Las quince páginas estáticas y `/app/` muestran el aviso antes de la cookie de
  reconocimiento; «Entendido» lo cierra y evita que reaparezca durante un año.
- Escape lo cierra en las páginas estáticas y en `/app/` sin guardar nada, y
  reaparece al recargar.
- No se crea cookie de tema en la primera visita ni antes de una elección
  explícita. Los dos nombres, valores, rutas, duración y atributos están
  declarados en la política.
- La ruta de política se sirve desde el artefacto de producción y enlaza desde
  footer y aviso.
- Se verifica build, pruebas de páginas públicas y flujo del diálogo; se
  actualiza `doc/` y se elimina de `wanna-bes.md` cualquier idea implementada.

## Fuentes normativas oficiales enlazadas en la política

- Reglamento (UE) 2016/679 (RGPD), especialmente artículos 5, 6, 12–15, 17–22,
  28, 32 y 44.
- Ley Orgánica 3/2018, de Protección de Datos Personales y garantía de los
  derechos digitales.
- Ley 34/2002, de servicios de la sociedad de la información y de comercio
  electrónico, especialmente artículos 10 y 22.2.
- Guía de cookies de la AEPD, para describir de forma precisa las cookies
  propias técnicas y no confundirlas con cookies de terceros o de seguimiento.

## Dictamen 53 (2026-12-25): literales vigentes

En «Almacenamiento y conservación», la frase del dictamen 35.1 («…o hasta que sean sustituidos…», y la de evidencia y
resumen) se sustituye por: «Los informes públicos se conservan durante un máximo de 12 meses desde su publicación.»
seguida de los literales 11, 1 y 3 de [`legal-dictamen-53.md`](legal-dictamen-53.md).
