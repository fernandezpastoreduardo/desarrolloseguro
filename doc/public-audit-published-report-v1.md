# Informe público de auditoría v1

El contrato `public-audit-published-report-v1` define la proyección segura que
puede mostrarse para una auditoría pública. Incluye la cronología y el estado
de consentimiento, observaciones deterministas, hallazgos con gravedad y
certeza, fuentes, evidencia saneada, destinos observados, cobertura y límites.
No contiene tráfico bruto, valores de cookies, credenciales, cuerpos de
peticiones, ni texto libre producido por IA.

El Core valida el informe completo antes de aceptarlo. Las referencias a
fuentes, evidencias, atribuciones de organizaciones y consecuencias legales
deben resolver a elementos incluidos y compatibles. La identidad de un servicio,
empresa o jurisdicción requiere evidencia y fuentes; observar un hostname no la
establece por sí solo.

Una cifra solo puede publicarse cuando las observaciones esenciales están
completas y la rúbrica es válida. Si hay una infracción legal acreditada y
confirmada, el resumen debe nombrarla como `confirmed_legal_violation`; no se
puede ocultar bajo el resumen genérico de hallazgos acreditados. El catálogo
`public-audit-published-copy-v1` resuelve códigos a texto revisado y sustituye
códigos de hallazgo desconocidos por una descripción fija.

Un informe publicado tiene estado `complete` o `incomplete`. Si el trabajo
termina técnicamente como `failed`, no crea un informe ni una entrada de
historial; su diagnóstico seguro se presenta en el estado del trabajo. Un
informe `incomplete` puede conservar las etapas fallidas y sus causas
concretas, pero muestra la nota como no evaluable cuando falta evidencia
esencial.

El informe publica `factGroups` y el resultado íntegro de la rúbrica. Core lo
recalcula con los hallazgos, evidencia y fuentes del mismo informe y compara el
resultado con la nota visible, incluidos los topes. Por ello, grupos o
penalizaciones omitidos no pueden acompañar una nota aparentemente válida.
Cada observación marcada `observed` debe citar evidencia. El parser también
conserva el código de moneda de tres letras en mayúsculas sin convertir
cantidades, exige condiciones para explicar la escala legal y rechaza
caracteres Unicode de formato o control en nombres de servicios, organizaciones
y jurisdicciones.

El cómputo de escala por organizaciones verificadas sigue pendiente de definir
una identidad empresarial auditable. Hasta cerrar esa regla, el parser no
acepta organizaciones en los grupos de rúbrica ni debe usarse como contrato
completo para publicar esa penalización.

Este contrato es una proyección ética de auditoría; no representa una
certificación ni modifica los informes históricos.
