# Interpretación Luna de interfaz de consentimiento v1

## Alcance de T10-H3

Definir un resultado de interpretación visual distinto del informe de auditoría.
Una inferencia posterior de Luna puede clasificar la presencia del aviso y
proponer el significado de controles visibles, pero no crea hallazgos legales,
no modifica la nota y no ejecuta acciones de navegador.

## Contrato de salida

- Objeto JSON exacto con versión `public-audit-consent-ui-interpretation-v1`,
  `bannerPresence` (`visible`, `not_visible`, `indeterminate`), `certainty`
  (`confirmed`, `candidate`, `uncertain`) y hasta 16 controles.
- Cada control contiene solo `intent`, `role`, `label`, `nodeIndex` y
  `certainty`. Intenciones permitidas: `reject_optional`, `reject_all`,
  `accept_all`, `manage_preferences`, `withdraw`, `close`. Roles: `button`,
  `link`, `checkbox`, `switch`. El label es texto exacto de un nodo filtrado,
  UTF-8 y máximo 128 caracteres; el índice apunta a la lista semántica recibida.
- El parser vuelve a ligar cada índice a la captura usada en esa solicitud y
  comprueba igualdad exacta de rol y texto. Solo se aceptan nodos accionables
  y no se permiten índices, roles o etiquetas inventados. No admite HTML,
  selectores, scripts, URL, clases, instrucciones, evidencia libre, argumentos
  de acciones, notas ni penalizaciones.
- No se repiten pares de índice/intención. Los controles pueden quedar como
  candidatos o inciertos; su clasificación no demuestra que exista un CMP
  válido ni que una elección haya sido respetada.
- La salida es una interpretación no confiable y acotada; nunca autoriza por sí
  sola un click. Una futura automatización debe aplicar una política determinista
  independiente, estados de seguridad, comprobación de visibilidad/unicidad y
  límites de red/acción.
- La inferencia no puede solicitar herramientas. No se registra ni persiste
  entrada visual o salida libre.

## Aceptación TDD

1. Acepta respuestas válidas con cero o más controles y clasificaciones
   explícitas; rechaza claves extra, versión incorrecta, arrays excesivos,
   estados desconocidos y valores fuera de límites.
2. Rechaza referencias de nodo fuera de rango, roles no accionables, texto que
   no coincide exactamente con la captura y pares duplicados antes de actuar.
3. Trata todo texto de captura como dato hostil y entrega al consumidor solo el
   objeto estructurado saneado. No calcula nota, evidencia legal ni estado de
   consentimiento registrado.
4. No añade dependencias. Pruebas Core afectadas, typecheck, lint y Sonar pasan.
   Documentar después en `doc/`; no retirar nada de `wanna-bes.md`.
