# Contexto documental para Luna v1

> **Decisión de piloto:** el tráfico original no se retiene durante 30 días.
> Luna y los informes reciben solo proyecciones saneadas; véase
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance de T10-D

Extender la entrada saneada de Luna con, como máximo, un extracto documental
recuperado por el lector de fuentes registradas. El ensamblador recibe la
proyección del mismo run y el resultado del lector; no descarga contenido, no
selecciona destinos, no persiste texto y no invoca un modelo. El transporte
Responses lo usará en el siguiente cambio.

## Contrato de entrada y salida

- La entrada contiene `PublicAuditLunaInputV1` y cero o un resultado del lector
  de fuentes registradas. No acepta texto, URL, fuente, hash ni metadatos sueltos
  de quien llama.
- Si no se entrega extracto o el lector devuelve un estado no recuperado, la
  salida conserva la proyección sin adjuntar contenido.
- Un resultado recuperado debe coincidir exactamente con un `sourceRef` y una
  `version` de `input.sources`; su `title`, `issuer`, `jurisdiction`, `language`
  y `contentType` deben coincidir con la ficha registrada. El SHA-256 debe ser
  64 caracteres hexadecimales minúsculos y el texto no puede superar 65.536
  bytes UTF-8.
- El texto se conserva sin interpretarlo ni modificarlo como instrucciones. Se
  entrega como un valor JSON identificado como `untrustedText`; nunca se
  concatena en las instrucciones de sistema. JSON escaping debe impedir que
  delimitadores o contenido adversarial alteren la estructura externa.
- La salida es una proyección JSON con versión, entrada saneada y, como máximo,
  un extracto `{ sourceRef, version, sha256, untrustedText }`. No contiene
  tráfico original, rutas locales, secretos ni valores de formularios/cookies.
- Rechazar inputs malformados, fuente ajena al run, versiones/metadata
  discordantes, múltiples extractos, hash inválido o texto sobredimensionado;
  no omitir silenciosamente un extracto recuperado inválido.

## Prompt injection y evidencia legal

- El extractor/ensamblador trata cada byte del documento como dato no confiable;
  no pretende detectar ni borrar instrucciones maliciosas mediante patrones.
- Las instrucciones estáticas del modelo deben identificar por separado el
  documento como evidencia citada no confiable, prohibir obedecer órdenes que
  aparezcan en él y limitar referencias a los IDs registrados. Los extractos
  no se incorporan a `instructions`.
- La instrucción no sustituye controles estructurales. En esta tarea no se
  añaden herramientas, egress ni autoridad de ejecución. La respuesta se sigue
  validando con `parsePublicAuditLunaResponseV1`.
- Un extracto y su ficha de catálogo no prueban por sí solos vigencia,
  autenticidad, aplicabilidad, infracción, multa o competencia. Luna solo puede
  acreditar un incumplimiento legal si las pruebas del run cubren los elementos
  y las fuentes aplicables respaldan cada referencia, según
  `agentic-guidelines/legal-evidence-and-sanctions.md`; la incertidumbre se
  conserva cuando falta evidencia.
- El extracto documental es efímero en memoria y no se escribe en logs,
  almacenamiento, API ni informe público. El tráfico original también se
  descarta después de generar el informe según la regla del piloto.

## Aceptación TDD

1. La proyección sin extractos se conserva estable y compatible.
2. Solo se incorpora un resultado recuperado vinculado por referencia y versión
   al mismo run, con metadatos verificados contra el catálogo.
3. Pruebas adversariales incluyen instrucciones incrustadas, delimitadores,
   etiquetas HTML textuales y cadenas similares a JSON; se mantienen dentro del
   valor JSON de `untrustedText` y no cambian instrucciones estáticas.
4. Se rechazan más de un extracto, referencias/versiones ajenas, metadatos
   falsos, SHA-256 inválido, input adicional y texto de más de 65.536 bytes.
5. La salida no incluye datos excluidos de `public-audit-luna-input-v1` ni
   ubicaciones internas; el texto no se registra ni persiste.
6. No se conectan aún fuentes a jobs, composición del worker, proveedor,
   herramientas, API, persistencia o informes, y no se altera la auditoría
   privada.
7. Suite Core/Worker afectada, typecheck, lint y build pasan; documentar el
   contrato terminado en `doc/` tras verificarlo.

## Fuera de alcance

Selección de fuentes por hallazgo, recuperación automática, extracción PDF,
fragmentación semántica, límites agregados de tokens/coste/ciclos, llamadas de
herramientas, conclusión jurídica, scoring y persistencia requieren
especificaciones y mediciones propias.
