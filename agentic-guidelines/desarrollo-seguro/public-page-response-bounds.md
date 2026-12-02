# Límite de respuestas HTML públicas

## Objetivo

La lectura de una página pública no debe fallar por un límite por respuesta
incoherentemente bajo con el presupuesto global del perfil. Debe conservar
límites deterministas de memoria y procesamiento para páginas HTML grandes.

## Alcance y reglas

- Limitar cada respuesta pública que pueda inspeccionarse como HTML a 1 MiB,
  para GET inicial, redirecciones HTTP y documentos enlazados de políticas.
- Mantener los presupuestos globales vigentes de bytes, solicitudes y duración
  por perfil; el nuevo límite no los amplía.
- Aplicar el mismo límite a los parsers de señales pasivas y extracción de
  enlaces. Mantener el límite de nodos del DOM, el máximo de enlaces y la
  limpieza que impide persistir HTML, URLs de recursos, cookies o texto crudo.
- Si una respuesta supera 1 MiB, conservar el error técnico acotado y dejar la
  observación incompleta. No truncar y presentar como completa una medición
  parcial.
- El límite debe ser común a los perfiles y documentos afectados, sin
  excepciones por hostname.

## Criterios de aceptación

1. Las respuestas hasta 1 MiB pasan el límite del transporte y pueden llegar a
   los parsers acotados; una respuesta superior falla con el código existente.
2. Los parsers de señales y enlaces procesan HTML de 278 KiB y siguen
   rechazando cuerpos de más de 1 MiB.
3. Las cotas globales del transporte, límites de nodos, enlaces, extracción y
   privacidad permanecen vigentes.
4. El recorrido `domain-v5` de una página pública de 278 KiB termina el GET
   inicial sin `response_size_limit_exceeded` y conserva solo la evidencia
   agregada ya permitida.
