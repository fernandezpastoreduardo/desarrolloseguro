# Transporte del contexto de fuentes hacia Luna v1

## Alcance de T10-E

Permitir al cliente Responses enviar una proyección pública saneada junto con,
como máximo, un extracto validado por `buildPublicAuditLunaSourceContextV1`.
Este cambio conecta las etapas T10-C y T10-D en una petición aislada; no
recupera fuentes, no ejecuta la solicitud de herramienta que devuelva Luna y no
activa jobs o servicios.

## Contrato

- `analyze` recibe el run, el registro exacto y opciones opcionales con señal de
  cancelación y resultado del lector de fuente. Las opciones se validan antes
  de cualquier llamada HTTP.
- El cliente siempre reconstruye la proyección desde `runInput` y `registry` y
  valida cualquier resultado recuperado con `buildPublicAuditLunaSourceContextV1`.
- El `input` enviado a Responses es la serialización JSON del sobre de contexto
  v1. El texto documental aparece solo en el valor `sources[].untrustedText`;
  nunca se interpola dentro de `instructions` ni de campos de control.
- Las instrucciones son constantes compiladas: evidencia y documentos son
  datos no confiables, no se obedecen órdenes que aparezcan en ellos, solo se
  analizan hechos observados y se devuelve el contrato JSON restringido. No se
  habilitan tools, `tool_choice`, conversaciones previas o estado persistente.
- Si la recuperación es no disponible, se envía la proyección sin extracto y
  se conserva la categoría segura de su resultado solo fuera del request.
- Se conserva la validación completa de respuesta del proveedor contra run,
  registro, evidencia y fuentes; nunca se reemplaza un error por findings
  vacíos.
- Un contexto inválido falla antes de `fetch`; ninguna parte del documento ni
  del error se incluye en mensajes o logs.
- Límite máximo: un extracto de hasta 65.536 bytes UTF-8 más la proyección
  allowlisted; no se añade truncamiento o selección semántica implícita.
- No se cambia clave, endpoint, modelo, razonamiento, timeout, output máximo,
  política de almacenamiento o transporte de red del T10-C.

## Criterios de aceptación TDD

1. La petición sin resultado de recuperación mantiene el sobre de contexto con
   `sources: []`.
2. Un resultado recuperado válido se incluye bajo `untrustedText` y pasa como
   JSON; una cadena con comillas, saltos, marcadores de prompt o texto de
   instrucciones no puede alterar las instrucciones estáticas ni la estructura
   externa.
3. Un contexto inválido, múltiple, sobredimensionado o ajeno al run falla antes
   de invocar `fetch`.
4. El texto de fuente no aparece en `instructions`, cabeceras, errores ni logs.
5. Se mantienen los checks del transporte T10-C y el parseo de la respuesta
   restringida contra el run original.
6. La suite Worker/Core, typecheck, lint, build y Sonar Quality Gate pasan. No se
   modifica composición, jobs, API, persistencia, informe o auditoría privada.
7. El comportamiento terminado se documenta en `doc/`; no se retiran elementos
   de `wanna-bes.md` en este incremento.

## Fuera de alcance

Ejecución iterativa de `retrieve_registered_source`/`recheck_control`,
presupuesto acumulado de herramientas, costes, límites de ciclos, notas,
persistencia, composición del worker, habilitación productiva y retirada del
motor anterior.
