# Sello verificable en el footer de DesarrolloSeguro.org

## Objetivo

Mostrar en el pie de las páginas públicas de Desarrollo Seguro la insignia
verificable correspondiente a `desarrolloseguro.org`, usando el widget público
de sellos ya existente.

## Alcance y comportamiento

- Incluir el widget en `index.html`, `metodologia.html`, `privacidad.html` y
  `sello.html`. La página `verificar.html` no lleva una segunda insignia: es el
  destino que comprueba los sellos.
- Autorizar `desarrolloseguro.org` en la identidad de emisión/verificación del
  API y en la validación del widget. Mantener las identidades autorizadas de
  Grumphya.
- La insignia aparece únicamente tras verificar en servidor el token, el
  origen, la certificación activa y el informe certificado vigente. Si falta o
  falla cualquiera de esas condiciones, se mantiene oculta.
- Usar el mismo componente visual, marca y destino verificador que el widget
  existente. No mostrar una copia estática que pueda parecer certificada.
- La emisión del token sigue siendo una operación explícita de producción y
  requiere una certificación activa con informe vigente. El token público se
  inserta en el HTML del sitio y no caduca; puede revocarse (ver
  [`report-badge-validity.md`](report-badge-validity.md)).
- Ajustar las políticas CSP de las páginas afectadas para permitir el script
  local, la conexión same-origin y la imagen `blob:` usada por el widget, sin
  relajar otras directivas.
- Mantener estilos del componente en SCSS e integridad SRI de los scripts a
  través del builder público.

## Criterios de aceptación

1. Cada una de las cuatro páginas incluye una sola instancia del widget
   configurada para `desarrolloseguro.org`; la página de verificación no se
   autorreferencia.
2. El builder genera scripts con SRI y la CSP permite solo lo requerido por el
   widget. El navegador puede cargarlo y ejecutar la verificación.
3. El API emite y verifica sellos para `desarrolloseguro.org` y conserva el
   comportamiento de Grumphya; dominios ajenos siguen rechazados.
4. Sin un token válido o sin certificación activa/fresca no aparece ninguna
   insignia de aprobación. Con una verificación válida se muestra y enlaza a
   la verificación pública.
5. La documentación humana describe la ubicación del sello y las condiciones
   bajo las que aparece.

## Dictamen #15: comportamiento fail closed y denominaciones

Fuente: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartado B.6.

### Widget incrustado

- Validación en servidor con fail closed. Se muestra el sello solo si el token es válido, el sello está activo y el token está vinculado al dominio autorizado.
- No se muestra el sello en ninguno de estos casos: token inexistente, inválido, manipulado, expirado, asociado a otro dominio, sello suspendido o retirado, servicio de verificación inaccesible o respuesta indeterminada.
- No se reutiliza indefinidamente una respuesta favorable en caché.
- No se incluyen imágenes alternativas que reproduzcan el sello activo cuando falla la verificación. Las condiciones de utilización prohíben reproducir manualmente una imagen estática del sello (art. 21 Ley 3/1991).
- Un error técnico no se interpreta como incumplimiento del titular.
- No se muestra un aviso negativo en su lugar: basta con no mostrar el sello.

### Denominaciones (decidido por el abogado, sustituye a cualquier denominación que equiparara el fallo de validación del token con «sello caducado»)

| Situación | Denominación |
|---|---|
| Token expirado | «Token de verificación expirado» |
| Error temporal de comunicación | «Verificación no disponible» |
| Sello suspendido | «Verificación pendiente» |
| Retirado por incumplimiento | «Sello retirado» |
| Retirado por falta de verificación | «Sello retirado por imposibilidad de verificación» |
| Estado real desconocido | «Estado no verificable» |

«Sello caducado» no se usa automáticamente cuando solo ha fallado la validación del token.

### Ficha pública de verificación

Texto de la ficha cuando no es posible confirmar el distintivo (título: «Estado del sello no verificable»):

> En este momento no ha sido posible confirmar la validez del distintivo de DesarrolloSeguro asociado a este sitio web.
>
> Esta circunstancia no acredita por sí misma la existencia de incumplimientos ni permite determinar si el distintivo ha sido suspendido o retirado.

La página `verificar.html` aplica esta ficha así. No recibe el motivo de una
revocación ni distingue suspensión de informe no fresco, por lo que no afirma
más de lo que sabe. El mensaje es siempre el texto anterior y el título depende
del código de la verificación:

| Código | Título |
|---|---|
| `network_failure` | «Verificación no disponible» |
| `report_not_current` | «Verificación pendiente» |
| `badge_expired`, `badge_revoked`, `redirect_not_valid`, `hostname_not_authorized` y cualquier otro | «Estado del sello no verificable» |

Las denominaciones «Token de verificación expirado», «Sello retirado» y
«Sello retirado por imposibilidad de verificación» no se usan: los tokens no
caducan y la revocación no registra motivo.

### Panel privado del titular

> El distintivo no se está mostrando en el sitio web porque no ha sido posible validar su token o confirmar su estado activo. Consulte el estado de la certificación y la configuración del mecanismo de integración.

### Registros, directorio y condiciones

- Directorio de sellos activos: excluir los suspendidos y los retirados.
- Registros internos: conservar motivo y fecha de cada cambio de estado.
- Los textos de suspensión y retirada del dictamen n.º 14 se usan en la ficha y en los mecanismos informativos de DesarrolloSeguro; no es obligatorio trasladarlos al sitio auditado.
- Las condiciones de utilización prohíben reproducir manualmente el sello.

### Tareas derivadas

- `SEAL-1`: ficha pública (estado no verificable) y panel privado (texto de arriba), widget fail closed con las denominaciones de la tabla, exclusión del directorio. Pruebas: cada estado de la tabla, token de otro dominio, respuesta indeterminada y ausencia de imagen alternativa.
