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

1. Mantener el constructor T08-H como componente sin efectos laterales.
2. Añadir un coordinador dedicado al runtime nuevo, con cliente Docker inyectado
   y funciones pequeñas para red, proxy, browser y cleanup.
3. Añadir un laboratorio aislado específico para la topología nueva. LAB-04 y
   sus pruebas legacy permanecen intactos.
4. Ejecutar módulo, contratos, runtime Docker, integración PostgreSQL y suite de
   regresión privada antes de conectar el runtime a la cola pública.
5. Documentar estado operativo y límites humanos en `doc/`; declarar el motor
   público listo solo después de comprobar el recorrido final, no por pasar
   pruebas del constructor o stubs de Docker.

## Límites

Este incremento no cambia la auditoría privada, la red de producción de otros
servicios, certificación, API/persistencia, UI ni despliegue. La red egress
controlada sigue limitando la política del proxy a HTTP/S, puertos aprobados y
destinos públicos fijados por conexión; la red Docker interna por sí sola no
sustituye esa validación SSRF.
