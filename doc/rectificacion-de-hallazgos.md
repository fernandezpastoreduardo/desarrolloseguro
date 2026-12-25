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
4. **Decidir.** Para cada hallazgo, elige entre mantenerlo (si la evidencia se reproduce) o reconocer el error (si el hecho no se reproduce o la clasificación, el texto o la atribución son erróneos). Si el error queda demostrado, publica un informe nuevo corregido con un nuevo análisis del sitio, marca el informe anterior como rectificado (ver abajo) y comunícalo al solicitante. El informe anterior no se modifica ni se borra y caduca según la retención.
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

## Marcar un informe como rectificado

La marca se guarda aparte; el informe original no cambia. No hay página ni API para colocarla. Una persona operadora ejecuta en la base de datos, con la credencial propietaria del esquema (`ds_migrator`) o la administradora:

Antes de anotar, archiva el texto público de cada versión. Exporta el informe (`report_json`) a un fichero, escribe las marcas en otro (`[]` o una lista de `{"reviewedAt":"2026-12-24T10:00:00.000Z","element":null,"siteChange":false}`) y, desde `apps/desarrollo-seguro/web`:

```sh
node scripts/render-public-report-version.mjs informe.json marcas-antes.json antes.html
node scripts/render-public-report-version.mjs informe.json marcas-despues.json despues.html
```

`reviewedAt` debe ser la misma fecha que pases a la función. Si hay informe nuevo, genera también su texto con `[]`. Pasa el contenido de cada fichero a `psql` como variable (``\set antes `cat antes.html` ``).

```sql
SELECT public.ds_annotate_public_audit_report_rectification_v1(
  '<informe anterior>',
  '<informe nuevo>',        -- o NULL si no se ha publicado
  '<fecha y hora de la revisión, p. ej. 2026-12-24T10:00:00Z>',
  '<motivo>',               -- measurement_error | catalog_false_positive | wording_error | site_change
  '<elemento>',             -- finding | finding_classification | score | NULL (sin determinar)
  '<código del hallazgo>',  -- solo con finding o finding_classification; si no, NULL
  '<quien aprueba>',        -- identificador interno: minúsculas, cifras, «-» o «_»
  :'antes',                 -- texto público antes
  :'despues',               -- texto público después
  NULL                      -- texto del informe nuevo, si lo hay
);
```

No hay texto libre: el hallazgo debe estar en el informe y el público lo ve con su título ya publicado. Si el elemento no está claro o no es ninguno de la lista, usa `NULL, NULL`. Usa `site_change` solo si el informe era correcto cuando se observó: se publica «El sitio fue observado posteriormente con un comportamiento diferente.», no como rectificación. Cada llamada distinta añade una entrada al historial. **No se puede quitar ni corregir**: comprueba los datos antes.

Cada rectificación, con la copia completa de sus textos, se conserva al menos cinco años desde su fecha, aunque el informe se elimine a los 90 días; la base impide borrarla antes. No hay purga posterior (sin decidir).

El aviso al público usa los textos del dictamen 33 y depende de `DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED` en la API, **apagada por defecto**. Mientras esté apagada, la marca queda registrada pero el informe se ve igual que antes. Encendida, el informe marcado muestra el aviso antes del veredicto; si la base no puede leer las marcas, el informe no se sirve (503).

## Qué no puede hacer hoy el procedimiento

No existe mecanismo técnico para:

- retirar, borrar o editar un informe publicado;
- mostrar la marca en el listado de informes de un dominio: solo aparece al abrir el informe;
- excluir un dominio del historial desde una solicitud;
- registrar los casos en la base de datos.

La retención de los informes es de 90 días desde su finalización y el historial de rectificaciones se conserva aparte; pasado ese plazo, la reproducción solo es posible con una captura nueva. Aviso: hoy la purga de esos 90 días falla con los informes publicados por un trabajo (la referencia desde `ds_public_audit_jobs` la impide); está pendiente de corregir.
