# Flujo de inspección visual de consentimiento por Luna v1

## Alcance del incremento T10-H6

Componer el análisis público inicial de Luna con la inspección visual T10-H5.
El flujo es una función pura de orquestación en memoria; no se integra aún en
jobs, worker composition, persistencia, API ni informe (T12). No ejecuta
controles, clicks, navegación ni cambios de consentimiento.

## Contrato y límites

- Ejecutar exactamente una llamada de análisis inicial. Conservar su respuesta
  validada sin cambiar hallazgos.
- Las instrucciones del análisis pueden proponer como máximo una de estas
  solicitudes restringidas: `recheck_control`,
  `retrieve_registered_source` o `inspect_consent_ui`. La petición visual no
  contiene argumentos y se refiere solo a `before_consent` del run ligado.
- En este incremento, solo `inspect_consent_ui` se atiende por este flujo. Las
  otras propuestas devuelven un resultado `unsupported_request`; no se llama
  red, controles ni otra herramienta por ellas.
- Si se solicita inspección visual, hacer a lo sumo una captura y una
  inferencia adicional, siguiendo T10-H5. Limitar el máximo a dos llamadas de
  IA en total. No repetir solicitudes de herramienta ni iniciar otro ciclo.
- Devolver `{ response, consentUi }` por separado. La interpretación visual no
  altera hallazgos ni run, no constituye evidencia acreditada, no produce nota
  y no se conserva como informe.
- La captura solo se mantiene en memoria durante la llamada y se descarta al
  terminar, ante cancelación o error. La respuesta pública no contiene PNG,
  árbol accesible, texto libre del proveedor ni excepciones.
- Reutilizar inyecciones existentes de cliente y flujo visual; no añadir
  dependencias ni acceder a la auditoría privada.

## Aceptación TDD

1. La prueba falla antes de implementar el compositor.
2. No hay petición: una llamada inicial, cero capturas/inferencias y resultado
   `no_request`.
3. Petición visual: una llamada inicial, una captura y una inferencia; ambos
   resultados quedan separados y no se devuelve imagen.
4. Petición de otra herramienta: una llamada inicial y resultado explícito
   `unsupported_request`, sin captura ni red adicional.
5. Cancelación antes del análisis evita llamadas; cancelación entre el análisis
   y la captura o durante inferencia no inicia/reintenta acciones y descarta la
   captura.
6. La respuesta inicial se conserva byte por byte en forma estructurada y los
   hallazgos no se modifican por la interpretación visual.
7. Typecheck, lint, pruebas focalizadas e integradas, suite Worker y Quality
   Gate local pasan. No se toca composición de producción, contratos públicos,
   persistencia, informe ni auditoría privada.

## Fuera de alcance

Ejecución de `recheck_control`/`retrieve_registered_source`, ciclo de nueva
respuesta de hallazgos, presupuesto de llamadas para la auditoría completa,
jobs, persistencia, API e informe.
