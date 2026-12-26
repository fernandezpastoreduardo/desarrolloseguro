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
- Nginx envía logs de acceso a stdout y errores warning o superiores a stderr.
  El formato de acceso puede incluir URI con query, fecha, método, estado,
  referente y user-agent. El campo de dirección remota de Nginx corresponde al
  proxy Caddy; Nginx no sustituye ese valor por la IP real del visitante.
- Los contenedores de Desarrollo Seguro escriben en journald (retención de 21 días,
  fichero diario) y el VPS copia a syslog (rotación semanal, 3 copias): como mucho
  28 días (comprobado el 26 de diciembre de 2026). La política declara un máximo de
  30 días. El proxy Caddy de entrada no tiene access log, pero sus errores registran
  la IP, la fecha y hora, la dirección solicitada y las cabeceras del navegador, y se borran por tamaño (5 × 20 MB), sin plazo por edad; la política
  lo declara. No se gestiona desde este repositorio.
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

La tecla Escape cierra el diálogo sin aceptar nada: no se guarda ninguna cookie
ni dato, y el aviso vuelve a aparecer al recargar o cambiar de página.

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
