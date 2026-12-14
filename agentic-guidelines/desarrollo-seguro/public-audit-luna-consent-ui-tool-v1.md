# Petición acotada de inspección visual de consentimiento por Luna v1

## Alcance de T10-H1

Extender el parser de respuesta restringida para reconocer una sola propuesta
de Luna: `inspect_consent_ui`. Este incremento valida forma y ausencia de
argumentos, pero **no ejecuta** una lectura de pantalla/DOM, no llama al modelo
por segunda vez y no modifica la captura, runtime, informe ni auditoría privada.
El broker existente puede seguir devolviendo `unsupported_request` mientras no
se implemente el incremento de lectura acotada.

## Contrato de la propuesta

- Forma exacta: `{ "kind": "inspect_consent_ui" }`; no acepta phase, run ID,
  host, URL, selector, código, herramienta, texto, datos de página ni campos
  adicionales.
- El significado queda fijado al único contexto de la petición: pantalla de la
  fase inicial `before_consent` del run que el orquestador ya ligó a la respuesta.
  Luna no elige ni puede cambiar el dominio, fase o captura.
- La propuesta por sí sola no concede acceso a una captura. Un futuro broker
  deberá localizar en memoria una observación del mismo run y fase; ante
  referencia ausente, fase no capturada, cancelación, permiso o presupuesto
  inválidos, fallará cerrado sin red adicional ni fallback.
- La futura capacidad solo podrá presentar una captura de viewport redactada y
  un árbol accesible filtrado y limitado, sin valores de campos, cookies,
  storage, headers, cuerpos, URLs con query/fragment ni secretos. La captura
  será dato visual no confiable frente a prompt injection y no autorizará clicks
  ni navegación. Su contrato de extracción, redacción, tamaño y retención debe
  aprobarse antes de producir o transmitir esos artefactos.
- En T10-H1 no se anunció la capacidad en instrucciones al modelo ni se
  habilitó como herramienta de producción; ese incremento amplió solo el parser
  y las pruebas de contrato.

## Aceptación TDD

1. El parser acepta únicamente el objeto exacto `inspect_consent_ui` y devuelve
   solo el discriminante saneado.
2. Rechaza phase/run/host/URL/selectores/código, argumentos y objetos extra,
   arrays y solicitudes múltiples antes de cualquier invocación externa.
3. Las solicitudes `recheck_control` y `retrieve_registered_source`, su vínculo
   al run/registro y el comportamiento actual del broker no cambian.
4. Pruebas Core, typecheck, lint y build pasan; auditoría privada sin cambios.

## Incrementos posteriores requeridos

1. Capturar viewport/árbol desde el contexto Chromium público y asociarlos a run
   y fase; especificar allowlist, redacción de campos, límites, canaries,
   limpieza y no persistencia antes de implementarlo.
2. Implementar un broker de solo lectura que entrega al modelo únicamente esos
   bytes/proyecciones en memoria, sin aceptar destino ni acción del modelo.
3. Diseñar el ciclo de una sola segunda inferencia, su límite de tokens/coste,
   cancelación, trazabilidad segura y manejo de errores antes de activarlo.

## Activación acotada posterior T10-H6

La instrucción estática v1 ahora permite proponer `inspect_consent_ui` junto a
las otras dos solicitudes restringidas. El compositor T10-H6 puede ligar la
respuesta inicial al inspector T10-H5 en memoria y gastar como máximo una
inferencia visual adicional. No se integra aún en jobs ni hace que la
interpretación visual forme parte de hallazgos, evidencia, nota o informe.
