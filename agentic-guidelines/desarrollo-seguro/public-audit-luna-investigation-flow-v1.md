# Enrutador de investigación acotada de Luna v1

## Alcance del incremento T10-I5

Unificar el análisis inicial y el despacho de la única solicitud estructurada
que admite Luna: fuente registrada, recheck determinista o inspección del
viewport inicial de consentimiento. La respuesta final a fuente/recheck es
terminal. La inspección visual ejecuta su intérprete de visión autorizado y
también termina; no hace clicks ni análisis de texto adicional.

## Comportamiento y presupuestos

- Un análisis de texto inicial por ejecución.
- Ninguna solicitud: devolver respuesta inicial, sin herramientas.
- Fuente registrada: una lectura restringida; solo si se recupera, un análisis
  de texto final con `retrievedSource`. No exponer el texto leído en el resultado.
- Recheck: una observación determinista; solo si está disponible, un análisis
  de texto final con `recheck` filtrado.
- Inspección visual: una captura read-only y una inferencia de visión; no invocar
  recheck/fuente ni hacer una segunda llamada de análisis de texto.
- Cualquier herramienta de la respuesta final es terminal y no se ejecuta.
- Máximo por run: dos llamadas de análisis de texto, una lectura de fuente, un
  recheck de red, o (en la rama visual) una inferencia de visión. Solo se toma
  la rama de la solicitud inicial; no se acumulan ramas.
- Cancelaciones se respetan entre etapas. Errores del cliente se propagan sin
  ocultar una respuesta previa como si el flujo hubiera concluido bien.
- Resultado categórico y tipado; ninguna excepción libre o contenido bruto de
  fuente/tráfico se devuelve.
- Si la reevaluación terminal solicita otra herramienta, marcarla como
  pendiente/no ejecutada; no presentar el estado como un análisis cerrado.
- El dispatcher limita cantidad de llamadas, no impone un deadline total. Cada
  cliente/broker conserva sus límites propios y la composición productiva debe
  aplicar el deadline global del job antes de habilitar el flujo.
- El recheck tiene un límite propio de 24 solicitudes/2 MiB; el cap de 16 MiB
  aprobado para captura aplica al análisis completo. La composición productiva
  debe descontar el consumo previo y negar el recheck si no queda cuota; esa
  contabilidad agregada aún no está implementada, por lo que este dispatcher no
  se puede activar en producción.
- La captura visual existente enmascara controles editables y filtra/sanea los
  nodos accesibles; la imagen aún contiene el resto del viewport público y se
  envía a OpenAI sin redacción de píxeles. No se guarda. Este límite debe quedar
  visible en el resultado/documentación hasta que la política de captura visual
  se refine.
- Reutilizar brokers/clientes existentes. Sin dependencias nuevas ni cambios a
  auditoría privada.

## Aceptación TDD

1. Cada una de las cuatro situaciones (sin solicitud y tres herramientas) usa
   solo el broker que corresponde y respeta sus presupuestos.
2. Fuente no disponible o recheck no concluyente no provoca segunda llamada.
3. La respuesta final no despacha otra herramienta.
4. Cancelaciones entre etapas y errores de fuente/recheck/IA no filtran texto o
   stacks ni producen éxito aparente.
5. Si la respuesta final solicita otra herramienta se informa como pendiente y
   no se vuelve a despachar.
6. Suite Worker, typecheck, lint, build y Sonar local pasan; documentar en
   `doc/`. Este dispatcher aún no se conecta a jobs ni API.

## Fuera de alcance

Persistencia, anotación de referencias nuevas, budget global de coste,
integración productiva, combinación de varias solicitudes, ejecución de acciones
del sitio o cambios al informe y a la rúbrica.
