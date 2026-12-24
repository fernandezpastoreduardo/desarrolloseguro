# Política de privacidad y aviso de primera visita

La política pública está en `/desarrollo-seguro/politica-de-privacidad.html`.
La página «Privacidad y alcance» sigue explicando la metodología y enlaza a la
política legal.

La política identifica a Eduardo Fernández Pastor y publica su domicilio y el
correo `contacto@desarrolloseguro.org`. Declara que no hay DPD designado, que la
base para auditorías/informes y seguridad operativa es el interés legítimo del
responsable (art. 6.1.f RGPD), y que el sitio de Desarrollo Seguro recibe el
mismo informe público de transparencia y la misma auditoría que los dominios de
clientes.

## Datos operativos comprobados

- La URL auditada incluye ruta y query; el informe público conserva ese alcance
  y puede consultarse por su identificador. No introduzcas consultas con
  credenciales, tokens o datos privados.
- El informe queda vigente 60 minutos. Vencer no lo elimina ni lo hace privado;
  la purga de producción se ejecuta a diario al superar 90 días desde el
  cierre, así que los datos pueden conservarse algo más de 90 días.
- Nginx no registra accesos (`access_log off`). Sus errores van a una tubería
  (`error_log /var/log/nginx-ds/error.pipe warn`) que lee un filtro: antes de
  escribir en disco, cada IP se trunca (IPv4 con el último octeto a cero; IPv6 a
  /48). Si el filtro está parado, las líneas se descartan: nunca se escriben sin
  filtrar. Los errores no salen por stdout ni stderr. La prueba
  `scripts/nginx-error-pipe.integration.mjs` comprueba con Nginx real que no queda
  ninguna IP completa en disco ni en el json-file de Docker.
- Determinados registros técnicos o de error pueden incluir temporalmente la dirección IP asociada a la petición, cuando resulte necesaria para diagnosticar fallos, proteger la infraestructura o investigar abusos. Estos datos se conservan con acceso restringido y durante el plazo indicado en esta política.
- Texto pendiente de publicación (dictamen 35, punto 5; no se publica hasta que el host esté corregido, comprobado con `scripts/log-dump/policy-host-gate.sh` en rc 0): Los registros rotados, los ficheros activos y los registros del sistema se eliminan o anonimizan dentro de los 30 días, salvo que exista una incidencia, reclamación, investigación o deber legal documentado que justifique una conservación más larga.
- Decisión abierta: la frase de la política sobre el plazo de conservación («dentro del plazo indicado en esta política») no tiene plazo publicado mientras el texto de 30 días esté pendiente. El dictamen 35 prevé un texto provisional, que no se publica aquí; el desarrollador debe decidir.
- Los contenedores de `compose.production.yaml` usan `json-file` con `max-size`
  50m y `max-file` 5 (anchor `x-ds-json-logging`). No hay rotación por edad en el
  propio json-file: el plazo de 30 días lo aplican la recreación periódica y la
  comprobación de retención, y solo se cumple en un host donde estén instalados.
- Lo que aún no está en ningún host: la plantilla de journald (`deploy/journald`,
  22 días de tope), los temporizadores de volcado, recreación y vigilancia, y la
  ventana de PostgreSQL (`scripts/log-dump/db-window-recreate.sh`), que no se ha
  ejecutado. Mientras no estén aplicados, el texto A2 del dictamen 34 no es cierto
  en producción: no desplegar hasta cumplirlo o revisar A2 con el abogado (ver
  `agentic-guidelines/desarrollo-seguro/legal-dictamen-34.md`).
- IONOS presta el VPS para la web, API y base de datos y trata allí los datos
  alojados para suministrar la infraestructura. El responsable confirma que la
  configuración actual no transfiere esos datos fuera del EEE.
- La inspección de solo lectura del VPS el 27 de noviembre de 2026 confirmó que
  las redes backend, edge y de entrada de Desarrollo Seguro son internas; API,
  worker y base de datos no tienen salida directa a Internet. El auditor
  processor es el único contenedor conectado a la red de egress pública, para
  consultar las fuentes y destinos que forman parte de los análisis.
- Una auditoría sí puede enviar solicitudes al sitio introducido y a recursos
  externos, incluso fuera del EEE; estos reciben la IP pública del VPS y la URL
  consultada. Esto es tráfico explícito de auditoría, separado de las
  transferencias de los datos alojados a proveedores.

## Aviso inicial

El aviso aparece en las quince páginas estáticas de `/desarrollo-seguro/` y en
`/app/` mientras no exista la cookie propia `ds-first-entry-notice-dismissed`
con valor `1`. Muestra el logo, el enlace a la política y el botón
«Entendido», junto con este texto:

> Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro
> u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros,
> publicidad ni analítica. No guardan datos sensibles y no vendemos datos
> personales.

Solo «Entendido» crea esa cookie: `Max-Age=31536000` (un año), `Path=/`,
`SameSite=Lax` y `Secure` cuando la página se sirve por HTTPS. El aviso y su
estado compartido son iguales en las páginas estáticas y en `/app/`. Borrar la
cookie desde la configuración del navegador hace que el diálogo vuelva a
aparecer. El almacenamiento local ya no es el mecanismo vigente para esta
preferencia.

Las páginas estáticas abren en modo claro sin crear una cookie ni seguir la
preferencia del sistema operativo. Cuando la persona elige un tema, se escribe
la cookie propia `ds-theme` con el valor `light` o `dark`, durante un año
(`Max-Age=31536000`), con `Path=/desarrollo-seguro`, `SameSite=Lax` y `Secure`
cuando la página se sirve por HTTPS. La selección se restaura entre las páginas
estáticas; `/app/` conserva su tema independiente.

El diálogo usa una superficie compatible con el tema activo, presenta foco en
«Entendido» y enlaza a la política de privacidad. No pide permiso para cookies
opcionales ni muestra controles de aceptar/rechazar porque este aviso solo
informa del uso de preferencias técnicas propias.

La política vincula las fuentes oficiales del RGPD, LOPDGDD, LSSI y guía de
cookies de AEPD. No se usa analítica, publicidad ni recursos remotos incrustados
en la web pública.
