# Dictamen jurídico n.º 15. Cierre de reservas, condiciones del piloto, denominación de las evaluaciones y visualización del sello

Fecha de recepción: 2026-12-22. Ámbito: España y Unión Europea. Destinatario: DesarrolloSeguro. Respuesta a la consulta 11.

Objeto: resolver las reservas pendientes del dictamen n.º 14 y establecer los criterios jurídicos aplicables a la presentación de futuras dimensiones de evaluación, la denominación de la puntuación global y el comportamiento del distintivo de certificación.

## A. Cierre de reservas del dictamen n.º 14

### 1. Identificación de la cookie ttp de TikTok

Dictamen: favorable a su incorporación condicionada a la verificación documental independiente. La política oficial de cookies de TikTok es fuente primaria admisible para identificar las tecnologías que documenta. Deben distinguirse tres elementos:

| Identificador | Naturaleza |
|---|---|
| `_ttp` | Cookie documentada por TikTok. |
| `ttp` | Denominación cuya identificación específica como cookie debe verificarse. |
| `ttp` en Events API | Parámetro de comunicación que no acredita por sí mismo la existencia de una cookie homónima. |

La coincidencia entre el nombre de una cookie y un parámetro de una API no permite establecer automáticamente que ambos sean la misma tecnología.

Requisitos para activar la entrada (todos obligatorios): identificación literal de `ttp` como cookie en documentación oficial; finalidad expresamente documentada; correspondencia con el dominio o contexto de utilización; fuente y fecha de verificación; conservación del fragmento documental; entrada diferenciada de `_ttp`.

Estado de la reserva: el abogado no ha podido verificar independientemente el contenido actual de la política oficial de TikTok. No procede declarar cerrada la reserva ni recomendar la activación basándose solo en la investigación comunicada por DesarrolloSeguro. **`ttp` se mantiene inerte hasta completar la comprobación.** Fundamento: art. 22.2 LSSI y principio de diligencia en la identificación y publicación de información relativa a terceros.

### 2. Confirmación de interpretaciones

**2.a. Acceso restringido.** Favorable. El texto neutro del dictamen n.º 13 queda sustituido por la redacción de origen indeterminado del n.º 14 cuando exista evidencia de una restricción pero no pueda atribuirse suficientemente su origen. Texto definitivo:

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría no ha sido posible acceder a su contenido debido a una restricción cuyo origen no se ha podido determinar.
>
> La comprobación ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

Cuando no exista evidencia de una restricción y solo se haya producido un error de comunicación, se usa el texto específico de error de red. Severidad informativa, 0 puntos, completitud incompleta, cuantía sancionadora no procede.

**2.b. Control de rechazo sin contexto de consentimiento.** Favorable a la interpretación propuesta, con una precisión sobre el estado no concluyente. Un control «Rechazar» que no pueda vincularse inequívocamente a la gestión del consentimiento no se contabiliza como control de rechazo. Su existencia como control ambiguo tampoco obliga automáticamente a declarar incompleta la comprobación si existen otras evidencias suficientes para resolverla.

| Escenario | Resultado |
|---|---|
| Control de rechazo con contexto acreditado | Rechazo identificado |
| Control de rechazo inequívocamente ajeno a las cookies | Ignorar |
| Control de rechazo con contexto indeterminado | No contabilizar |
| Control ambiguo y ausencia de otras evidencias suficientes | No concluyente |
| Ausencia de controles acreditada mediante comprobaciones suficientes | Evaluar conforme a la regla de ausencia de mecanismo |
| Tecnologías exclusivamente exentas y evaluación suficiente | No aplica |

La incertidumbre sobre un control no debe transformarse en declaración de inexistencia del mecanismo de consentimiento. Texto publicable:

> Durante la auditoría no ha sido posible determinar de forma concluyente la existencia de controles destinados a gestionar el consentimiento del usuario.
>
> Las evidencias disponibles no permiten establecer si los elementos identificados cumplen dicha función. Este resultado no acredita por sí mismo un incumplimiento normativo.

Fundamento: art. 22.2 LSSI; arts. 4.11 y 7 y considerando 32 RGPD.

### 3. Activación de Luna durante el piloto

Dictamen: favorable a adaptar las medidas al alcance reducido del piloto, **desfavorable a posponer las obligaciones jurídicas previas al tratamiento**. Piloto, ausencia de usuarios reales, `noindex`, dominios autorizados, volumen reducido y ausencia de explotación comercial reducen riesgos, pero ninguna circunstancia excluye automáticamente el RGPD: una página auditada puede contener datos personales de empleados, profesionales, clientes u otros terceros, y `noindex` no es control de acceso.

**3.a.** La evaluación del interés legítimo debe realizarse **antes del primer tratamiento** de datos personales amparado en esa base; no es adecuado iniciar el tratamiento y documentar después su legitimación como procedimiento ordinario. En un piloto limitado puede ser breve y proporcionada (documento interno con finalidad, necesidad, riesgos, alternativas, garantías y resultado de la ponderación).

**3.b. Adaptación de las diez condiciones del dictamen n.º 14:**

| Condición | Exigencia durante el piloto |
|---|---|
| Base jurídica y evaluación de interés legítimo | Previa al tratamiento, cuando corresponda |
| Evaluación de riesgos | Previa, proporcionada al piloto |
| Evaluación de impacto completa | Solo si resulta legalmente exigible |
| Acuerdo de encargado del tratamiento | Previo, si el proveedor trata datos personales por cuenta de DesarrolloSeguro |
| Verificación de retención, entrenamiento y subencargados | Previa, cuando resulte aplicable |
| Minimización de las regiones enviadas | Desde el primer análisis |
| Bloqueo de capturas completas no minimizadas | Desde el primer análisis |
| Validación determinista de resultados | Desde el primer uso con efectos sobre el informe |
| Estado indeterminado ante evidencias insuficientes | Desde el primer uso con efectos sobre el informe |
| Documentación de flujos, conservación y transparencia | Previa y proporcionada al tratamiento |

**3.c. Modalidades del piloto simplificado:**
- **A. Datos sintéticos:** pruebas sobre páginas y capturas ficticias sin datos personales reales; el RGPD no es aplicable a esos datos.
- **B. Regiones efectivamente anónimas:** auditorías reales con envío exclusivo de regiones sin información personal identificable; debe evaluarse el tratamiento local previo de las capturas originales.
- **C. Capturas con datos personales:** envío al proveedor de IA de imágenes con información de personas identificadas o identificables; requiere satisfacer previamente las obligaciones aplicables del RGPD.

Resolución: se recomienda comenzar con A y B. No es necesario bloquear las pruebas con datos sintéticos mientras se completa la evaluación contractual y jurídica del proveedor. Para auditorías reales deben existir medidas suficientes para evitar que una región considerada anónima contenga inadvertidamente datos personales. El carácter experimental reduce la escala del riesgo, pero no es excepción jurídica al RGPD. Fundamento: arts. 5, 6, 24, 25, 28, 32 y 35 RGPD.

## B. Cuestiones nuevas

### 4. Presentación de las «Notas por partes»

Dictamen: favorable a mostrar las seis dimensiones como funcionalidades futuras, incluso cuando algunas no tengan metodología de medición definida. No hay prohibición general de anunciar funcionalidades previstas; el riesgo aparece si la presentación induce a interpretar que ya existen, han sido evaluadas o forman parte de la puntuación actual (arts. 5 y 7 Ley 3/1991 de Competencia Desleal).

**4.a.** Dimensiones: Privacidad, Cumplimiento legal, Rendimiento, Accesibilidad, Seguridad y Transparencia, todas «Próximamente». No es necesaria una metodología definitiva para anunciar una dimensión futura, siempre que exista intención razonable de desarrollarla y no se garantice una disponibilidad o fecha que no pueda sustentarse. **Cuando todavía no exista una metodología definida, la expresión «Previsto» es más prudente que «Próximamente»**, pues esta última puede transmitir expectativa de disponibilidad cercana.

**4.b.** El texto «Aún no calculamos estas partes por separado. La nota de este informe no depende de ellas.» es aceptable en términos generales pero ambiguo: si la puntuación actual ya incorpora comprobaciones relacionadas con privacidad, seguridad o transparencia, podría interpretarse que ninguna de esas materias influye en la nota. Debe distinguirse entre las comprobaciones individuales existentes y las futuras puntuaciones independientes por dimensión.

Texto definitivo recomendado:

> Las puntuaciones independientes por dimensión todavía no están disponibles. La nota global de este informe se calcula exclusivamente mediante las comprobaciones actualmente implementadas, sin utilizar estas futuras puntuaciones parciales.

Variante más breve para la interfaz:

> Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.

Presentación aprobada: título «Notas por partes»; subtítulo «Dimensiones previstas para futuras versiones de la evaluación.»; cada dimensión con «—» y la etiqueta «Próximamente» (o «Previsto»); y la frase breve debajo.

| Elemento | Dictamen |
|---|---|
| Mostrar dimensiones no implementadas | Admitido |
| Mostrar dimensiones sin metodología definida | Admitido como previsión |
| Mostrar puntuaciones ficticias | No admitido |
| Mostrar un cero como puntuación provisional | Desaconsejado |
| Mostrar barras de progreso que aparenten resultados | Desaconsejado |
| Utilizar «Próximamente» | Admitido con expectativa razonable |
| Utilizar «Previsto» | Admitido y preferente cuando no exista planificación concreta |
| Prometer una fecha sin fundamento | Desaconsejado |
| Incorporar estas dimensiones a la publicidad como prestaciones disponibles | No admitido |

Resolución: no se aprecia riesgo significativo de publicidad engañosa si se mantiene separación visual y textual inequívoca entre funcionalidades disponibles y previstas. Fundamento: arts. 5 y 7 Ley de Competencia Desleal; art. 61 TRLGDCU cuando resulte aplicable.

### 5. Denominación «Evaluación ética»

Dictamen: jurídicamente admisible como denominación de una metodología privada, pero **se recomienda modificar la denominación de la nota global** cuando incorpore dimensiones técnicas heterogéneas: denominar «Evaluación ética» a una puntuación que combina privacidad, seguridad, accesibilidad, transparencia y rendimiento puede inducir a interpretar que es una valoración integral de la conducta ética del titular (la auditoría no evalúa necesariamente prácticas laborales, responsabilidad ambiental, actividad empresarial o comportamiento comercial).

Relación de dimensiones con la ética digital: Privacidad directa; Cumplimiento legal relevante pero legalidad y ética no son equivalentes; Rendimiento indirecta y dependiente de criterios; Accesibilidad directa (inclusión); Seguridad relacionada con diligencia; Transparencia directa.

Denominaciones: «Evaluación ética» admisible con delimitación expresa; «Evaluación ética digital» más precisa; «Evaluación de responsabilidad digital» adecuada; «Evaluación integral del sitio web» admisible pero «integral» puede exagerar; «Evaluación técnica y de responsabilidad digital» adecuada; **«Evaluación global de DesarrolloSeguro» recomendada; «Índice de DesarrolloSeguro» recomendada**; «Certificación de cumplimiento legal» y «Certificación ética» desaconsejadas.

Recomendación: usar **«Evaluación global»** para la puntuación agregada de las seis dimensiones y conservar «Evaluación ética digital» para una valoración específica si se desea. Pie aprobado bajo la nota: «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.»

Texto aprobado si se mantiene «Evaluación ética»:

> La evaluación ética digital de DesarrolloSeguro es una valoración realizada conforme a una metodología propia que considera aspectos técnicos, de privacidad, seguridad, accesibilidad, transparencia y cumplimiento normativo dentro del alcance de las comprobaciones efectuadas.
>
> No constituye una valoración integral de la conducta ética del titular del sitio web ni una certificación general de cumplimiento de todas sus obligaciones legales.

Texto aprobado si se adopta «Evaluación global»:

> La evaluación global de DesarrolloSeguro combina los resultados de las dimensiones analizadas conforme a los criterios y ponderaciones establecidos en su metodología.
>
> La puntuación refleja exclusivamente el alcance de las comprobaciones efectuadas y no constituye una acreditación general de cumplimiento normativo ni de ausencia de riesgos.

**5.e. Compensación entre dimensiones.** Debe impedirse que puntuaciones elevadas en rendimiento o accesibilidad neutralicen incumplimientos graves acreditados en privacidad, seguridad o cumplimiento legal. Se ratifica el sistema de topes: incumplimiento informativo acreditado → tope global 50/100; instalación sin consentimiento y ausencia acreditada de mecanismo visible → tope 39/100; comprobaciones esenciales indeterminadas → puntuación provisional y sin sello; resultados favorables en otras dimensiones no eliminan los topes; criterios de exclusión del sello independientes de la media ponderada. Son decisiones metodológicas de DesarrolloSeguro, no umbrales legales.

Resolución: no se exige abandonar «Evaluación ética», pero se recomienda reservarla para una valoración específicamente delimitada y denominar «Evaluación global» al resultado agregado. Fundamento: arts. 5 y 7 Ley de Competencia Desleal y principios de transparencia y diligencia en la publicación de valoraciones.

### 6. Sello caducado, no verificable o ausente

Dictamen: favorable al comportamiento actual del widget (no mostrar el distintivo cuando no pueda verificarse su validez). No hay obligación legal general de mostrar un aviso informando de que un sitio ha dejado de disponer de un distintivo privado; la obligación principal es evitar que se presente como vigente una certificación que no lo está o cuya validez no puede verificarse.

**6.a.** Widget incrustado: no mostrar un sello no verificable. Ficha pública de DesarrolloSeguro: informar del estado real cuando se mantenga accesible. Panel privado del titular: informar del motivo de la desactivación. Directorio de sellos activos: excluir suspendidos o retirados. Registros internos: conservar motivo y fecha del cambio de estado. Los textos de suspensión y retirada del dictamen n.º 14 se destinan a la ficha de verificación y mecanismos informativos de DesarrolloSeguro; no se exige trasladarlos al sitio auditado mediante el widget.

**6.b.** Fail closed: token válido y sello activo → mostrar; token inexistente, inválido, manipulado, expirado, asociado a otro dominio, sello suspendido o retirado, servicio de verificación inaccesible o respuesta indeterminada → no mostrar.

**6.c.** No usar automáticamente «Sello caducado» cuando solo ha fallado la validación del token. Denominaciones: token expirado → «Token de verificación expirado»; error temporal de comunicación → «Verificación no disponible»; sello suspendido → «Verificación pendiente»; retirado por incumplimiento → «Sello retirado»; retirado por falta de verificación → «Sello retirado por imposibilidad de verificación»; estado real desconocido → «Estado no verificable».

**6.d.** Texto para la ficha de verificación:

> **Estado del sello no verificable**
>
> En este momento no ha sido posible confirmar la validez del distintivo de DesarrolloSeguro asociado a este sitio web.
>
> Esta circunstancia no acredita por sí misma la existencia de incumplimientos ni permite determinar si el distintivo ha sido suspendido o retirado.

**6.e.** Texto para el panel privado: «El distintivo no se está mostrando en el sitio web porque no ha sido posible validar su token o confirmar su estado activo. Consulte el estado de la certificación y la configuración del mecanismo de integración.»

**6.f.** El widget no debe mostrar el sello antes de completar la verificación; no reutilizar indefinidamente una respuesta favorable en caché; comprobar la vinculación del token con el dominio autorizado; respetar suspensión y retirada; no incluir imágenes alternativas que reproduzcan el sello activo cuando falle la verificación; no interpretar un error técnico como incumplimiento del titular. Las condiciones de utilización deben prohibir reproducir manualmente una imagen estática del sello (art. 21 Ley de Competencia Desleal).

Resolución: basta con no mostrar el sello en el sitio que lo incrusta; no es necesario sustituirlo por un aviso negativo.

## C. Resolución consolidada

| Apartado | Decisión |
|---|---|
| A.1 `ttp` | Pendiente de verificación documental independiente; inerte |
| A.2.a | Confirmada sustitución del texto del #13 |
| A.2.b | Rechazo sin contexto: no contabilizar; indeterminado si impide resolver |
| A.3 | Luna en piloto: documentación proporcionada pero previa al tratamiento; modalidades A y B |
| B.4 | Notas por partes aprobadas como funcionalidades futuras; «Previsto» preferente sin metodología; texto nuevo |
| B.5 | «Evaluación global» recomendada; topes mantenidos |
| B.6 | Widget fail closed; ficha pública informa; token expirado ≠ sello caducado |

Reservas pendientes: comprobación documental independiente de `ttp` de TikTok; condiciones contractuales efectivas del proveedor de IA. No se ha inspeccionado el código ni cotejado en tiempo real las versiones consolidadas de las referencias normativas. Denominaciones, topes y criterios de presentación son decisiones metodológicas recomendadas, no exigencias legales expresas.
