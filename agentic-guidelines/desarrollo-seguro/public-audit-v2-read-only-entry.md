# Consulta de informes públicos V2

> **Retirada (decisión del usuario, 24/12/2026: no hay historial).** La web V2 no tiene vista de historial ni enlaces a ella: las direcciones antiguas (`?audit-host=`, `?view=history`) abren «Solicitar análisis» con el dominio ya escrito, sin enviarlo; el informe ofrece «Analizar otra web» y «Volver a analizar esta». La API de historial se conserva sin uso visible. Sustituye a lo que este documento diga sobre la vista.

> **Estado actual:** la lectura está implementada. La admisión (V2-1), el consumidor (V2-2) y el
> procesador de red (V2-3) también lo están, con sus banderas apagadas por defecto. Las frases de
> «captura y admisión quedan para incrementos posteriores» de la sección final describen el corte
> original y no el estado actual.

## Objetivo

Proporcionar una primera entrada navegable en `/app/v2/` para consultar el
historial público de un dominio y abrir informes V2 que ya estén persistidos.
Esta entrega solo permite lectura. No inicia una auditoría ni promete que haya
informes disponibles.

## Límites

- La ruta V2 queda separada de la experiencia y los contratos legacy. Las rutas
  existentes no cambian de comportamiento.
- La página ofrece búsqueda de historial por dominio y apertura de un informe
  por su identificador validado. Los enlaces entre informes permanecen en
  `/app/v2/`.
- La API expone únicamente `GET` para historial e informe bajo
  `/api/desarrollo-seguro/v1/public-audit-v2/` en esta capacidad.
  La activación de lectura usa una bandera propia. No registra ni habilita el
  `POST` de admisión, la cola de trabajos ni el worker.
- El cliente omite credenciales, solicita `no-store`, limita el cuerpo recibido
  y valida estrictamente dominio, identificador y esquema antes de presentar
  datos.
- Se aceptan solo informes con el contrato publicado V2. Un resultado
  incompleto o no evaluable conserva su estado y límites; nunca se etiqueta
  como auditoría completa ni se muestra una nota que el contrato declare
  insuficientemente fundamentada.
- La interfaz no expone tráfico bruto, cookies completas, secretos ni datos
  internos de captura.
- Una búsqueda sin resultados explica que todavía no hay informes V2
  disponibles para ese dominio y remite a la sección «Solicitar análisis»
  definida en [`public-audit-v2-admission.md`](public-audit-v2-admission.md).
  La consulta de historial en sí nunca solicita análisis.

## Criterios de aceptación

1. `/app/v2/` carga directamente y al actualizar el navegador; el resto de
   `/app/` conserva su ruta y comportamiento.
2. Una búsqueda de dominio usa solo el endpoint GET de historial. Dominio
   inválido, error de red, respuesta mal formada y respuesta de otro dominio se
   explican sin mostrar contenido crudo.
3. La lista muestra fecha y estado de cada informe; los informes sin nota
   evaluable se identifican como tales. Abrir una entrada carga el informe por
   ID y valida su dominio esperado.
4. El informe y sus enlaces a otros informes permanecen en `/app/v2/` y
   presentan resumen, cronología, estados de consentimiento, hallazgos,
   observaciones de datos y receptores, fuentes, cobertura y límites del
   ReportV2 recibido. No publican evidencia bruta sensible.
5. La API puede habilitar la lectura sin exponer `POST` de admisión. Con la
   bandera ausente o apagada, las rutas de lectura no están disponibles; con
  ella activa, un test de contrato confirma que el controlador registrado para
  `public-audit-v2` no expone admisión POST.
6. Pruebas cubren API de lectura, estado/loading/error/vacío de la vista,
   recorrido historial→informe, acceso directo por URL y regresión de la
   experiencia legacy. La integración V2 conserva además las pruebas de salud
   existentes del API para verificar disponibilidad y respuesta 503 ante la
   caída del almacenamiento.
7. Typecheck, lint, build y pruebas integradas afectadas pasan. El artefacto
   compilado resuelve `/app/v2/` por la política SPA del servidor sin requerir
   dependencias nuevas.
8. Todas las rutas y estados de `/app/v2/`, incluido el informe abierto,
   muestran la navegación principal y el pie de página de las vistas públicas:
   enlaces a Inicio, Actualidad, Metodología, Privacidad y alcance, Sello e
   informes, Cómo funciona este servicio y Política de privacidad.

## Implementación y activación

La implementación se divide en cambios funcionales revisables: primero
lecturas de API con activación independiente, después la ruta y presentación
web conectadas a esas lecturas. Cada cambio incluye su especificación y
documentación humana en el mismo commit que el código. La captura y admisión de
nuevos análisis quedan para incrementos posteriores; solo se ofrecerán cuando
el worker V2 pueda completarlos y persistir un informe real.
