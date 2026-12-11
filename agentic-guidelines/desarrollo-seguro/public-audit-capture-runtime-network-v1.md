# Runtime de red del capturador público v1 (T08-I)

## Alcance y decisión aprobada

Componer el runtime nuevo de captura pública sobre una red Docker interna por
análisis. El browser y el proxy de ese análisis comparten esa red; solo el
proxy se conecta también a la red de egress controlada configurada para el
runtime. El browser no recibe acceso de red directo a destinos públicos.

Este runtime es nuevo y separado del coordinador compartido de auditorías
privadas/legacy. No modifica su `--network none`, consumidores, protocolo,
permisos, persistencia, rutas ni pruebas. No permite conservar el motor legacy
como fallback público.

## Contrato de redes y contenedores

- Para cada UUID de análisis se crea una red `internal` con nombre determinista
  validado y etiqueta que contiene ese UUID. Se rechazan nombres o labels que
  no pertenezcan al análisis activo.
- El proxy público se lanza en la red de egress configurada, sin puertos de
  host publicados, con imagen fijada, usuario no privilegiado, filesystem
  read-only, límites de recursos, sin credenciales de destino y política DNS/IP
  fijada por conexión. Después se conecta a la red `internal` del job con el
  alias fijo `public-capture-proxy`.
- La imagen/ejecución del browser se conecta exclusivamente a la red `internal`
  del job. Usa el endpoint fijo `http://public-capture-proxy:3128` a través del
  proxy de navegador. El hostname, URL o parámetros del usuario nunca pueden
  cambiar endpoint, alias, red o imagen. El browser no hereda variables de
  entorno; solo recibe configuración fija y los datos de solicitud saneados.
- No se permite modo `host`, red Docker por defecto, otra conexión de red para
  el browser, puerto publicado, ruta del host, socket Docker, almacenamiento
  persistente, montaje de workspace ni logging Docker. El proxy no expone un
  puerto al host y aplica los límites SSRF T04 y redirects T06.
- La red de egress se selecciona exclusivamente de configuración operativa
  validada, nunca de datos del análisis. La red `internal` por job y el
  contenedor proxy llevan labels del UUID para cleanup exacto. No se destruye
  una red de egress preexistente compartida.
- El coordinador del runtime público es el único propietario de creación,
  conexión y borrado. Cada recurso marcado `mayExist` antes de llamar Docker;
  ante timeout/cancelación/fallo se intenta cleanup terminal de browser, proxy
  y red del job. Errores de cleanup quedan como diagnóstico explícito y bloquean
  el informe completado.

## Pruebas obligatorias antes de integrar a jobs

1. TDD del constructor/orquestador: crear red `--internal` del UUID, iniciar
   proxy en egress configurada sin puertos host, conectar con alias fijo,
   ejecutar browser solo en la red interna y eliminar solo recursos del job.
2. Pruebas de rechazo para red/imagen/nombre/alias ajeno, URL o hostname desde
   request, flags inyectadas, proxy inesperado y network mode host/default.
3. Gate Docker local con fixture HTTPS sintética: la navegación a la fixture
   funciona usando el proxy; la conexión TCP directa desde browser a la IP de
   fixture falla. El mismo gate verifica que el browser tiene una sola red y
   que la red de job está marcada `internal`.
4. El proxy rechaza loopback, RFC1918, link-local, reservado, IP literal,
   respuestas DNS mixtas/rebind, puertos y esquemas fuera de la política, y
   redirecciones externas sin reautorización por salto. Fallos dan captura
   incompleta/fallida, nunca informe satisfactorio.
5. Cleanup probado después de éxito, error de proxy/browser y cancelación: no
   quedan contenedores ni redes etiquetados con el UUID; redes/volúmenes ajenos
   permanecen intactos. Diagnósticos son allowlisted y no contienen URL, IP,
   payload, secreto o excepción libre.
6. Contrato e integración demuestran que los módulos privados/legacy y sus
   arrays Docker permanecen byte a byte sin cambios. No conectar jobs públicos
   hasta que pase el recorrido Docker y el test de regresión privada.

## Secuencia de implementación

1. **T08-I.1 — Orquestador de red por job:** mantener el constructor T08-H sin
   efectos laterales y añadir `public-audit-capture-runtime-v1.ts` con un
   cliente Docker inyectado. El contrato de entrada contiene UUID de ejecución,
   hostname ya normalizado, imagen de captura, imagen de proxy, red egress
   configurada y señal de cancelación; no admite valores Docker del usuario.
   El runtime debe validar UUID y configuración antes de Docker; crear una red
   `--internal` etiquetada para el job; iniciar el proxy detached en la red
   egress configurada, con label del mismo UUID y logging local rotado a dos
   archivos de 1 MiB, sin datos de navegación; conectarlo a la red interna con alias fijo
   `public-capture-proxy`; esperar readiness en sus logs acotados; ejecutar el capturador con el
   constructor T08-H y un request JSON por stdin; limitar stdout a 1 MiB y
   validar la respuesta con el parser T08-H. El proxy recibe el límite de
   tráfico aprobado de 16 MiB. En `finally` elimina capturador, proxy y red
   interna en ese orden, aunque el comando de captura o la cancelación fallen;
   nunca elimina la red egress. Cada recurso se considera potencialmente creado
   antes de invocar Docker para cubrir timeouts ambiguos. El resultado solo se
   devuelve si la respuesta y todo el cleanup son válidos. Probar orden exacto,
   argumentos sin mounts/puertos/host/default, límites de entrada/salida,
   cancelación, respuesta inválida, fallos de cada etapa y fallos de cleanup.
   Sin consumidores de producción ni tocar el coordinator legacy.
2. **T08-I.2 — Gate Docker aislado:** el runner `scripts/run-public-audit-capture-network-lab.sh`
   crea dos redes Docker `internal` por UUID. El navegador se conecta solo a la
   red del job; el proxy conecta la red del job y la red fixture; la fixture
   conecta solo a la red fixture. Los tres recursos llevan labels de UUID y rol,
   no publican puertos y no montan el socket Docker. La fixture usa una CA
   efímera y un certificado de servidor hoja con SAN del hostname único del
   run. El navegador confía la CA en NSS; la hoja y su clave privada solo se
   montan en la fixture y nunca se copian al contexto ni a las imágenes del
   laboratorio. Antes de construir imágenes, el preflight verifica que la CA
   tenga `CA:TRUE` y `keyCertSign`, y que la hoja tenga el SAN exacto y encadene
   correctamente a esa CA. El smoke de la imagen confirma que el PEM empaquetado
   es una CA; el smoke aislado de navegador comprueba su importación y
   verificación con `certutil` en NSS. El proxy de laboratorio reutiliza
   el adaptador exact-host
   de LAB-04 y no tiene ruta a Internet. Un browser Playwright debe cargar la
   página sintética estática `/probe` por `public-capture-proxy` (la raíz `/`
   se reserva para el simulador de consentimiento), probar y confirmar fallos de
   TCP directo a IP pública y a la IP privada de la fixture, y recibir rechazo
   del proxy para loopback e IP literal privada. El runner comprueba `.Internal`,
   memberships exactas, ausencia de `PortBindings`, labels de ownership y
   limpieza terminal. Una red centinela sin label se crea antes y debe seguir
   existiendo después de limpiar recursos del run; luego el propio runner la
   elimina. Si una aserción de navegador falla, el runner informa cada
   comprobación como booleano y las respuestas del proxy como códigos de
   estado/categorías allowlisted; no imprime hostname, URL, título ni contenido
   de página. No se toca LAB-04. El Docker gate debe pasar localmente antes de
   cualquier push o integración en jobs; sus pruebas de contrato cubren
   comandos, límites, cleanup y rechazo de recursos ajenos.
3. **T08-I.3 — Integración pública:** solo después de I.1/I.2, evaluar un
   adaptador de job público separado y ejecutar el recorrido completo hasta
   PostgreSQL/API, además de regresión privada. La evidencia de un test unitario
   o de un mock Docker no autoriza esta conexión.
4. Documentar estado operativo y límites humanos en `doc/`; declarar el motor
   público listo solo después de comprobar el recorrido final.

## Límites

Este incremento no cambia la auditoría privada, la red de producción de otros
servicios, certificación, API/persistencia, UI ni despliegue. La red egress
controlada sigue limitando la política del proxy a HTTP/S, puertos aprobados y
destinos públicos fijados por conexión; la red Docker interna por sí sola no
sustituye esa validación SSRF.
