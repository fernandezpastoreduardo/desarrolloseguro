# Dictamen 32, punto 3: reglas de Google Analytics (2026-12-24)

Dictamen del abogado, recogido por norma 32 de `AGENTS.md`. Sustituye la decisión previa del desarrollador de mantener `/g/collect` y `/collect` con `cid` como reglas activas.

## Decisiones

- `/collect` con `cid`: se retira como regla activa de Google Analytics. Su petición se registra como «Tecnología de analítica no identificada de forma concluyente.», sin atribuir proveedor ni finalidad, sin hallazgo, tope ni penalización.
- `/g/collect` con `cid`: pasa a indeterminado. Sin hallazgo ni penalización; se retira del catálogo confirmado.
- Ninguna regla activa, por sí sola, produce el hallazgo «seguimiento de Google Analytics».
- Observación conservada como hecho técnico, sin atribución, tope ni penalización. Texto visible provisional admisible para lo indeterminado: «Se observó una petición a un servicio de Google que incluía un identificador o parámetro de correlación. No se ha podido confirmar mediante documentación actual del proveedor que la petición corresponda a una implementación de Google Analytics ni determinar con seguridad su finalidad.»
- Regla sustitutiva `/mp/collect`: solo si se cumplen todas las condiciones: endpoint oficial, host oficial compatible, estructura documentada, `measurement_id` y parámetros coherentes, documentación vigente y observación anterior a cualquier elección si se valora consentimiento. La presencia de `cid` no basta. Hoy no se cumple la observación previa a la elección, así que la regla queda documentada e inactiva.
- El literal «Tecnología de analítica no identificada de forma concluyente.» se usa cuando el informe afecta a la atribución sin afectar a la nota.
- Informes ya publicados: no se tocan; la corrección proporcional la gestiona el desarrollador.

Detalle técnico y pruebas: `agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md`, sección «Finalidad no exenta».
