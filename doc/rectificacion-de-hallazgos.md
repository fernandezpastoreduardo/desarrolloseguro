# Revisión y rectificación de hallazgos públicos

Esta página explica a las personas que operan DesarrolloSeguro.org cómo tramitar una petición de revisión de un informe público. La especificación para agentes está en [`agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md`](../agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md).

## Qué ve el público

La página [Metodología](../desarrollo-seguro/metodologia.html) incluye el apartado «Si un informe es erróneo». Indica:

- el único canal, `contacto@desarrolloseguro.org`;
- qué se revisa y el plazo objetivo de 10 días hábiles;
- que un incumplimiento legal acreditado con evidencia reproducible no se retira por desacuerdo con su calificación.

Hay un formulario construido al final del informe V2, pero no se muestra: está apagado en el backend (`DS_PUBLIC_REVIEW_REQUEST_ENABLED`, apagada por defecto). No la enciendas hasta que el abogado apruebe los textos provisionales de [la lista](../agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md). Hoy el canal es el correo.

## Cómo tramitar una petición

1. **Recibir.** Al llegar un correo, anota la fecha de recepción y asigna un número de caso. Responde con el acuse de recibo en 5 días hábiles.
2. **Comprobar la admisibilidad.** Verifica que el informe existe y que el hallazgo está identificado. La causa debe ser una de estas: error de medición reproducible, falso positivo del catálogo o de una regla, cambio posterior demostrable en el sitio o error de redacción. Si el motivo es solo el desacuerdo con la calificación legal de una conducta acreditada, no es una causa de rectificación; indícalo en la respuesta.
3. **Reproducir.** Repite la verificación con los datos conservados del informe (run, hechos de captura, versión del catálogo y de la regla). Si no bastan, haz una captura nueva con el mismo perfil y en el mismo laboratorio. Guarda el resultado de ambas.
4. **Decidir.** Para cada hallazgo, elige entre mantenerlo (si la evidencia se reproduce) o reconocer el error (si el hecho no se reproduce o la clasificación, el texto o la atribución son erróneos). Si el error queda demostrado, publica un informe nuevo corregido con un nuevo análisis del sitio y comunícalo al solicitante. El informe anterior no se modifica y caduca según la retención.
5. **Constancia.** Registra el caso fuera del repositorio y de la base de datos: número de caso, fechas, identificador del informe, hallazgo, causa, resultado de la reproducción, versión del catálogo y de la regla, decisión y fecha de respuesta.
6. **Responder.** Envía la decisión motivada en el plazo objetivo. Si el caso necesita una captura nueva o una revisión jurídica, comunica el motivo del retraso y la fecha prevista.

## Cerrar una solicitud del formulario

Envía primero la respuesta de cierre. Después, en la base de datos y con el rol propietario del esquema:

```sql
-- resultado: accepted, rejected, incomplete u out_of_scope
SELECT public.ds_close_public_review_request('<id>', 'rejected', '<fecha decisión>', '<fecha respuesta>');
-- solo si hay reclamación, investigación o deber legal (false para levantarlo)
SELECT public.ds_set_public_review_legal_hold('<id>', true);
```

A los 12 meses del cierre, el programador de retención borra motivo, correo, nombre y evidencia, salvo retención en suspenso. Borra a mano las copias del buzón.

## Datos del solicitante

- Conserva solo lo necesario: nombre o denominación, correo, dirección del informe, hallazgo, causa y evidencia aportada.
- No pidas documentos de identidad ni contraseñas.
- Las evidencias con datos de terceros se usan solo para la revisión y no se publican.
- Conserva la correspondencia 12 meses desde el cierre (dictámenes 38 y 39), salvo retención en suspenso.

## Qué no puede hacer hoy el procedimiento

No existe todavía un mecanismo técnico para:

- retirar o anotar un informe publicado: la tabla de informes es inmutable y rechaza cambios y borrados. La corrección se hace solo publicando un informe nuevo;
- mostrar una marca de rectificación en el informe público;
- excluir un dominio del historial desde una solicitud;
- registrar los casos en la base de datos.

Por eso, una corrección aceptada se traduce en un informe nuevo que se comunica por escrito, y el informe anterior no cambia. Los informes se purgan a los 90 días desde su finalización; pasado ese plazo, la reproducción solo es posible con una captura nueva.

La capacidad pendiente está registrada en [`wanna-bes.md`](../wanna-bes.md).
