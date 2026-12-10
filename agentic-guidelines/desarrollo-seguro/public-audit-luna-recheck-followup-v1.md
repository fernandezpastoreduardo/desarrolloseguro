# Reinterpretación de Luna tras un recheck v1

## Alcance del incremento T10-I4

Componer el análisis inicial, el broker de recheck determinista y una única
reevaluación de Luna. Esta composición permite que Luna use la medición
solicitada para revisar su primera interpretación. No se conecta a jobs, worker
productivo, persistencia, API ni scoring.

## Comportamiento y límites

- Ejecutar exactamente un análisis inicial y validar/despachar como máximo la
  única solicitud tipada de su respuesta.
- Solo `recheck_control` llega al broker de red en este flujo. Una respuesta sin
  solicitud, cancelada o con otra clase de solicitud termina sin recheck ni
  segunda llamada.
- Revalidar la respuesta inicial en el broker. Usar solo la operación fija y
  los datos bound al run descritos en
  [`public-audit-luna-recheck-tool-v1.md`](public-audit-luna-recheck-tool-v1.md).
- Solo `rechecked` con resultado válido permite una segunda llamada. Pasar ese
  resultado por la opción `recheck` del cliente, sin texto, campos libres o
  referencias nuevas. Fallo, resultado vacío, cancelación o estado no apto
  termina sin volver a llamar a Luna.
- La respuesta final es terminal: no ejecutar una segunda petición de
  herramienta. El máximo por ejecución es dos análisis y un recheck de red.
- Devolver la respuesta inicial, la respuesta final si existe y resultado/código
  del recheck saneado. No exponer excepciones, bytes crudos o nuevos findings
  acreditados automáticamente.
- Si la segunda llamada falla, propagar el error categórico del cliente y no
  devolver un resultado que parezca terminal correcto.
- No añadir dependencias ni cambiar auditoría privada.

## Aceptación TDD

1. Sin solicitud: una llamada IA y ninguna operación de recheck.
2. Recheck válido: análisis inicial, una operación fija y un análisis final con
   contexto `recheck`; ninguna herramienta de la respuesta final se ejecuta.
3. Solicitud de otra clase, recheck no disponible, cancelación o respuesta
   malformada no causan segunda llamada.
4. El límite de llamadas queda en dos incluso ante respuesta final con otra
   solicitud; errores no filtran datos y cancelación impide el paso siguiente.
5. Suite Worker, typecheck, lint, build y Sonar local pasan. Documentar en
   `doc/`; todavía no conectar a jobs ni informes.

## Fuera de alcance

Rechecks múltiples, fuentes, inspección visual, control de gasto entre jobs,
persistencia, scoring, API y ejecución productiva.
