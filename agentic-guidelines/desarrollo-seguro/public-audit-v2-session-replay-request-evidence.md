# Peticiones de grabación de sesión y mapas de calor: hecho observado y evidencia para una futura regla

Fuente: [`legal-dictamen-49-2026-12-25.md`](legal-dictamen-49-2026-12-25.md).

## Implementado: hecho observado (sin hallazgo, 0 puntos)

- La observación anota en la petición `documentedEndpoint: "clarity_collect"` cuando el host es `clarity.ms` o un
  subdominio y la ruta es `/collect`. No se guardan la URL, la ruta ni la consulta. La clave es opcional: las
  mediciones e informes anteriores no la tienen y siguen abriendo sin cambios (y no muestran el texto).
- La sección «antes de elegir» muestra el literal del dictamen 49 solo si hay, antes de elegir, una petición
  completada de tipo `script` y otra completada con `clarity_collect`, ambas reconocidas como Microsoft Clarity.
- Si además se observaron cookies o almacenamiento de Clarity antes de elegir, no se muestra: el literal dice que no
  se pudo determinar el acceso al dispositivo, y ese caso ya lo cubre la regla de almacenamiento.
- No crea hallazgos ni cambia nota, topes ni resumen.

## Pendiente, no implementado: evidencia que debe conservar la futura regla

Requiere regla aprobada. Antes de implementarla hay que decidir custodia, minimización y retención: hoy no se
guardan valores, cuerpos ni URLs, y conservarlos cambia esa garantía.

| Evidencia | Qué conservar | Para qué nivel |
| --- | --- | --- |
| Petición | método, host, ruta, nombres de parámetros, cabeceras enviadas (`Cookie`, `Referer`, `Origin`, `Content-Type`), tamaño y codificación del cuerpo; cuerpo decodificado solo en custodia restringida | 2 y 3 |
| Identificadores | campo en el que aparece cada uno (usuario, sesión, pestaña, página), origen (generado en esa carga, leído de cookie o almacenamiento, derivado del dispositivo) y comparación entre dos cargas limpias; huella, nunca el valor en el informe | 3 y 4 |
| IP, agente de usuario y dispositivo | qué datos de dispositivo viajan en cabeceras o cuerpo (UA, idioma, pantalla, zona horaria, URL y contenido de la página, eventos de ratón, teclado y desplazamiento) y que la IP llega al destino por la conexión | 3 |
| Momento | instante de la carga del script y de cada petición frente a la aparición del aviso y a la elección (ninguna, rechazo, aceptación); señal de consentimiento pasada a la herramienta | todos |
| Respuesta | código, cabeceras (`Set-Cookie`), cuerpo si ordena cambiar el comportamiento y redirecciones de sincronización | 3 y 4 |
| Comportamiento del script | lecturas y escrituras de cookies y almacenamiento, APIs de dispositivo consultadas, versión y hash del script, configuración servida (`track`, consentimiento) | 4 |
| Declaraciones | lo que la política de cookies y privacidad y la plataforma de consentimiento dicen de la herramienta (finalidad, categoría, base, estado por defecto), con fecha | contraste |
| Necesidad | por qué no era estrictamente necesaria para el servicio pedido por el usuario (finalidad documentada por el proveedor, servicio visitado, exenciones examinadas) | 5 |
| Reproducibilidad | dos cargas limpias concordantes, región de salida del medidor y versión del catálogo y de las reglas | todos |

Niveles (dictamen 49): 1 carga de script; 2 petición sin datos identificables acreditados; 3 datos personales o
identificadores; 4 acceso a información del dispositivo (art. 5.3); 5 estrictamente necesario. Solo 3 o 4 permitirían
un hallazgo.
