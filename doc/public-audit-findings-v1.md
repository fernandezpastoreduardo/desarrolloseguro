# Contrato de hallazgos de auditoría pública v1

Un hallazgo interpreta observaciones técnicas del mismo run. Se guarda como
tipo separado y enlaza referencias de evidencia y, cuando corresponda, fuentes.
No reemplaza ni modifica la observación determinista.

El contrato distingue gravedad y certeza. `candidate` significa que la
interpretación sigue sin acreditar y no se penaliza. `accredited` exige certeza
`confirmed` y evidencia enlazada. Un incumplimiento legal acreditado debe citar
una fuente de base legal y tener gravedad `grave` o `critical`. El catálogo T09
proveerá el artículo, versión normativa, calificación, sanción, organismo,
procedimiento y fecha de verificación asociados a esa referencia.

El módulo almacena códigos controlados, referencias y enumeraciones; no texto
de la página ni texto libre generado por Luna. El contrato todavía no calcula
la nota ni se integra con persistencia, API o el informe. Esas tareas conservan
el corte T11–T13 y sus especificaciones propias.

El esquema y sus límites están especificados en
[`public-audit-findings-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-findings-v1.md).

Verificación local: el test rojo inicial falló por la ausencia del módulo y
después pasaron 25/25 pruebas dirigidas, Core completo (690/690), Worker
(992 correctas, 2 omitidas), 17 contratos del laboratorio, lint, typecheck,
build y Quality Gate de SonarQube. El contrato sigue aislado: no se invoca
Luna ni se escribe en la base de datos o la API.
