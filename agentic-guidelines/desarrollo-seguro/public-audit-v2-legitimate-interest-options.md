# V2: opciones de interés legítimo activas tras rechazar el consentimiento

Estado: **pieza A implementada, detrás de la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED` (apagada por defecto y en `compose.production.yaml`)**. La especificación se aprobó el 2026-12-19 y la pieza A es la primera del «Troceo». La **pieza B (catálogo de tecnologías y finalidades) está implementada, sin conectar al flujo** (ver «Catálogo de tecnologías y finalidades (pieza B)»). La pieza C (decodificador TCF 2.3) está **implementada, sin conectar** (ver «Lectura TCF 2.3 propia»). La pieza D está **implementada en su parte pura, sin conectar** al flujo, al core ni al informe (ver «Candidato específico (pieza D)»). La pieza E sigue sin implementar: no se implementa hasta que el desarrollador indique abordarla (norma 17 de `AGENTS.md`).

Estado de la pieza A (2026-12-19): módulos `apps/desarrollo-seguro/worker/src/public-audit-v2-li-options-*` (tipos, clasificador de semántica, lector del panel con puertos inyectables, colector de solo lectura para el navegador, atribución de peticiones a fases, proyector de hechos y textos aprobados) con pruebas de módulo y una prueba Chromium del colector. **Conectada al flujo real** con la bandera encendida: el worker pide la lectura (`legitimateInterestOptions`), el coordinador y el ejecutor la realizan tras el estado inicial (F0) y, con `afterReject`, tras el clic de rechazo (F1). Solo el hecho inicial F0 con texto aprobado entra en el informe, como campo opcional `legitimateInterestOptions` (`{ phase: "F0", blockTitle, text }`) del contrato publicado; los informes sin el campo siguen siendo válidos. F1 se mide y valida en el contrato de observación, pero no se publica: no hay texto aprobado para esa fase. Sin la bandera, el resultado y el informe no cambian. La lectura no pulsa, no navega y no genera peticiones; su tiempo lo acota un plazo propio de 5 s y cualquier fallo es «no evaluable» (`panel_read_failed`), nunca un fallo de la observación. El coordinador no tiene bandera propia para esta lectura (la política de `compose.production.yaml` la reserva al worker, que es quien la pide).

Pendiente: la presentación del hecho en la vista del informe web, y la fase F3 (abrir el panel sin guardar), que no se ejecuta todavía.

Fuentes de decisión: entrevista de requisitos del 2026-12-19 sobre prácticas abusivas (7 respuestas, una pregunta por turno, recogidas en la sección «Decisiones del usuario») y dictamen #6 del abogado sobre interruptores de interés legítimo (2026-12-19), cuyos textos aprobados se reproducen literalmente en «Textos de publicación aprobados». Los fundamentos previos son el dictamen #4 (2026-12-18) y la base de cookies de [`legal-cookie-audit.md`](legal-cookie-audit.md).

Relación con otras guías: esta línea es independiente de [`public-audit-v2-consent-design-multi-cmp.md`](public-audit-v2-consent-design-multi-cmp.md) (diseño del consentimiento y varios CMP simultáneos). Esa spec no define ni implementa las opciones de interés legítimo, y esta no define los escenarios de varios controles. Tampoco cambian `/app/`, la auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni V1.

## Alcance y fuera de alcance

Dentro de alcance:

- Lectura de las opciones de interés legítimo (en adelante, LI) que el mecanismo de consentimiento presenta activadas, en las fases de observación definidas más abajo.
- Clasificación de esas opciones en hechos medidos, hechos independientes y candidatos según los niveles del dictamen #6.
- Un catálogo versionado de tecnologías y finalidades, separado de otros catálogos.
- Un decodificador propio de la cadena TCF 2.3, sin dependencias externas.
- Los dos textos de candidato y el texto de hecho inicial aprobados por el abogado.

Fuera de alcance:

- **Varios CMP simultáneos** y sus escenarios 1 a 4: línea de [`public-audit-v2-consent-design-multi-cmp.md`](public-audit-v2-consent-design-multi-cmp.md).
- **Resto de prácticas abusivas** del dictamen #4: muros de pago, número de proveedores, píxeles e iframes ocultos, first-party, nombrado de proveedores y cookies mal clasificadas. Son líneas aparte con su propia entrevista.
- **Flujo de oposición del artículo 21 RGPD** (oponerse al interés legítimo). Es una línea futura, con entrevista propia. Ver «Acciones distintas».
- Aceptar, retirar el consentimiento o cambiar preferencias. Ninguna fase de esta spec pulsa «Aceptar» ni «Guardar».
- Cualquier publicación de capturas, cadenas TCF completas o valores de cookies.
- Cualquier cuantía. Ningún hecho ni candidato de esta spec calcula ni muestra importes.

## Decisiones del usuario y del abogado

Respuestas de la entrevista de prácticas abusivas (2026-12-19), tal cual se dieron. Las marcas indican lo que cambió después.

1. **Primer bloque (Q1): A.** Interruptores de interés legítimo activados tras rechazar como hecho medido. Un candidato nunca se acredita por sí solo.
2. **Fuente del estado de los interruptores (Q2): C.** El estado guardado (cookie o almacenamiento, por ejemplo una cadena TCF) es la fuente principal para CMP de formato conocido. El panel abierto en la página sirve como comprobación cuando no hay formato conocido. Si ninguna fuente sirve, el resultado es «no evaluable».
3. **Publicación con tecnología no exenta tras rechazar (Q3): B.** [**Decidida por el abogado; sustituye a la decisión previa** (norma 32 de `AGENTS.md`). El dictamen #6 exige correspondencia entre proveedor, tecnología y finalidad. La condición conjunta simple no basta.]
4. **Tecnología no exenta para el candidato (Q4): B.** [**Decidida por el abogado; sustituye a la decisión previa** (norma 32 de `AGENTS.md`). El dictamen #6 fija un catálogo de tecnologías y finalidades concretas, no de empresas, con los campos de «Catálogo» y la correspondencia de la regla anterior.]
5. **Momento (Q5): B.** Tras rechazar, con el hecho y el candidato según Q3. El estado inicial se mide como dato, sin candidato. Ampliar el candidato al estado inicial requiere validación del abogado (pregunta abierta 1).
6. **Texto del candidato (Q6): A.** Borrador de la entrevista sustituido por el texto literal del dictamen #6 (sección «Textos de publicación aprobados»).
7. **Primera pieza (Q7): A.** Hecho medido simple de las opciones LI antes de elegir y tras rechazar, sin catálogo ni TCF. Después, B (catálogo), C (decodificador TCF 2.3) y D (candidato específico).

Decisiones del abogado (dictamen #6, 2026-12-19), que prevalecen sobre las respuestas anteriores en caso de conflicto (norma 32 de `AGENTS.md`):

- Favorable con condiciones: separar el estado de las preferencias del CMP, la finalidad declarada y la ejecución efectiva.
- Los candidatos y hechos no acreditan por sí solos la ejecución de un tratamiento ni una infracción.
- El estado TCF es una «preferencia técnica acreditada». No demuestra licitud ni ejecución.
- Publicación automática permitida sin revisión humana solo si se cumplen todas las condiciones de «Publicación».

## Modelo de hechos y niveles de clasificación

Los niveles del dictamen #6 se aplican de arriba abajo. Cada nivel no sustituye al anterior: un mismo caso puede producir varios.

| Nivel | Condición observada | Resultado publicable |
|---|---|---|
| 1. Hecho medido | Una opción de interés legítimo está activa antes de elegir, o tras rechazar | Hecho medido con fase, sin candidato |
| 2. Dos hechos independientes | Opción de interés legítimo activa y tracking sin relación demostrada con esa opción | Dos hechos publicados por separado, sin unirlos |
| 3. Candidato específico | Opción de interés legítimo activa y actividad tecnológica vinculada al mismo proveedor y a la misma finalidad, en el mismo flujo | Candidato con su texto aprobado, sin cuantía |
| 4. Incumplimiento LSSI 22.2 | Acceso o almacenamiento no exento sin consentimiento válido | Se publica como incumplimiento de la regla de cookies, aunque no se vincule a LI (regla de [`legal-cookie-audit.md`](legal-cookie-audit.md)) |

Reglas de clasificación:

- La condición conjunta simple (interruptor activo más tracking en la misma página) **no** basta para el nivel 3. Hace falta la correspondencia proveedor, tecnología y finalidad.
- El nivel 3 solo puede citar un único proveedor y una única finalidad. No cruza proveedores ni finalidades.
- Un candidato del nivel 3 requiere dos contextos limpios independientes con la misma correspondencia (pieza D).
- La discrepancia entre el panel y el estado técnico tiene su propio candidato (pieza E). No se mezcla con el nivel 3.

Acciones distintas. El informe no las confunde:

- Rechazar cookies (acción del mecanismo, sobre cookies).
- Retirar el consentimiento (acción sobre un consentimiento previo).
- Oponerse al interés legítimo (artículo 21 RGPD). Esta acción no se ejerce en ninguna fase de esta spec.

## Fases de observación

Cada fase se registra por separado, con su instante monotónico y su inventario. Un flujo parte de un contexto de navegador nuevo y limpio.

| Fase | Cuándo | Qué se registra |
|---|---|---|
| F0. Antes de interactuar | Tras la carga, antes de pulsar cualquier control | Opciones LI visibles y su estado; inventario de cookies y almacenamiento |
| F1. Tras rechazar | Después de un único clic de rechazo en el mecanismo | Opciones LI y su estado; inventario y peticiones posteriores al clic |
| F2. Tras recargar | Después de recargar la página | Opciones LI, estado guardado y peticiones posteriores a la recarga |
| F3. Inspección de preferencias | Abrir el panel de preferencias **sin guardar cambios**, después del cierre del presupuesto de escrituras | Opciones LI y estado; peticiones del propio panel en fase propia |

Reglas de fase:

- **El estado «por defecto» solo se afirma en F0 con contexto limpio** (ver texto de hecho inicial).
- **Abrir el panel no se atribuye al rechazo.** Las peticiones que genera el panel se registran en F3 y no cuentan como consecuencia de F1.
- **La persistencia se comprueba en F2**, no por la desaparición del banner. Un estado de rechazo visible en F1 no basta para afirmar que se conservó.
- **La comprobación de estado «activo tras rechazar» exige haber observado el estado antes de rechazar.** Así, «permanecen activas» solo se escribe cuando el estado previo y el posterior son conocidos. Si no, se usa «se han observado activas tras rechazar».

## Lectura del estado de las opciones

Orden de fuentes (pregunta Q2):

1. Estado guardado del CMP en formato validado y versionado (pieza C, TCF 2.3), contrastado con el panel cuando sea posible.
2. Panel visible tras abrirlo sin guardar (F3), como comprobación, cuando no haya formato conocido.
3. Si ninguna fuente sirve, el resultado es **«no evaluable»** con el motivo concreto. Nunca se trata como inactivo.

Pieza A usa solo la fuente 2 (panel visible). No usa catálogo ni TCF.

Reglas de interpretación:

- Un control etiquetado como «Me opongo» tiene la semántica invertida. Si está **activado**, indica oposición ejercida y no interés legítimo activo. Si está **desactivado**, el interés legítimo queda activo.
- Un control no identificado como opción de interés legítimo no cuenta. Una opción sin estado legible es «no evaluable».
- El texto libre de la interfaz no se guarda como evidencia (regla de [`legal-cookie-audit.md`](legal-cookie-audit.md)).

## Catálogo de tecnologías y finalidades (pieza B)

**Estado (2026-12-19): implementada, sin conectar.** Módulos `apps/desarrollo-seguro/worker/src/public-audit-v2-tech-catalog-*.ts` (tipos, validador de entrada, constructor del catálogo con duplicados, versión `tech-catalog-v1`, buscador y semilla) con pruebas de módulo. El buscador devuelve entrada única, «no catalogada» o «ambigua»; las dos últimas dan finalidad `not_evaluated` y nunca producen candidato. Ningún flujo de observación consulta el catálogo todavía. La semilla contiene solo Google Analytics (cookies `_ga` y `_ga_*`; el endpoint `/g/collect` estaba en el estado de 2026-12-19 y se retiró por el dictamen 32, 2026-12-24, versión `tech-catalog-v2`). Quedan fuera sin fuente acreditada: Hotjar (con la separación de `_hjCookieTest` y `_hjSessionStorageTest` pendiente), Meta, TikTok, Microsoft Ads, HubSpot y el resto de la lista de proveedores pendientes. Google Tag Manager y Matomo Cloud figuran como exclusiones documentadas, no como entradas.

El catálogo lista **tecnologías y finalidades concretas**, no empresas. Es independiente de dos otros:

- `apps/desarrollo-seguro/worker/src/privacy-tracker-curated-v1.ts`: reconocimiento de proveedores. No se modifica para esta función.
- Adaptadores de preferencias del CMP: lectura de formatos de cada mecanismo (pieza C y pieza A).

Campos de cada entrada:

- Proveedor, producto y tecnología.
- Cookie o patrón, tipo, dominio y endpoint.
- Finalidad, con su clasificación.
- Identificadores TCF asociados, si los hay.
- Fuente primaria.
- Fundamento jurídico declarado en la fuente.
- Excepciones aplicables (por ejemplo, medición de audiencia bajo condiciones).
- Fecha de revisión.
- Versión de la regla.
- Nivel de confianza.

Reglas del catálogo:

- **Revisión trimestral recomendada.** Es una recomendación metodológica, no una exigencia legal.
- **Tecnología no catalogada = hecho técnico con finalidad «no evaluada»,** sin candidato. Para incorporarla hace falta revisión humana.
- **Hotjar:** separar las cookies de comprobación (`_hjCookieTest`, `_hjSessionStorageTest`) del seguimiento individualizado. Solo el segundo puede formar parte de una correspondencia.
- **Google Tag Manager:** queda fuera por ser un contenedor. No se atribuye finalidad por su presencia.
- **Matomo Cloud:** exclusión prudencial del dictamen #6. Su entrada se mantiene como excluida hasta que se decida otra cosa (pregunta abierta 3).
- **Cookie `_ga` (dictamen 34, B2; dictamen 35 p.3):** permanece en el catálogo. Se reconoce con nombre exacto (`_ga`) o variante documentada (`_ga_*`), con instalación o lectura observada y con contexto de Google Analytics o Google Tag (campo `contextEvidence`, con `role`).
  - **Contexto directo** (confirma por sí solo): `google-analytics.com`, sus subdominios válidos y `analytics.google.com`.
  - **Contexto auxiliar** (solo corrobora junto a la cookie `_ga` observada): `googletagmanager.com` y `www.googletagmanager.com` con ruta `/gtag/js`. Por sí solo no confirma.
  - Indicios sin fuente observable hoy, **sin decidir**: configuración `gtag` y `measurement_id`. No se infieren.
  - Los hosts engañosos (`evilgoogle-analytics.com`, `googletagmanager.com.evil.example`) no coinciden.
  - Google Tag Manager `gtm.js` no es contexto.
  - Esto no revalida las reglas retiradas de `/collect` y `/g/collect`: la cookie y la petición son comprobaciones separadas.
  - Textos literales en `public-audit-v2-ga-dictamen-34-texts.ts`; el texto interno del dictamen 35 p.3 también.
- Fuentes admitidas: Ley 34/2002 (LSSI), guía de cookies y medición de audiencia de la AEPD, Directrices 2/2023 del CEPD, documentación del proveedor, GVL y Vendor Device Storage & Operational Disclosures de IAB Europe.

## Lectura TCF 2.3 propia (pieza C)

Estado: **implementada, sin conectar** al flujo del navegador. Módulos `apps/desarrollo-seguro/worker/src/public-audit-v2-tcf-*` (decodificador puro, puerto `__tcfapi` inyectable) con pruebas de módulo. Criterios C1 a C5 cubiertos por las pruebas, salvo la conexión a F2 (C4), que queda para la fase de conexión.

Fuente de formato: especificación de IAB Tech Lab «Consent string and vendor list formats v2» (repositorio GDPR-Transparency-and-Consent-Framework, carpeta `TCFv2`, fichero «IAB Tech Lab - Consent string and vendor list formats v2.md», copia raw de `master`, que en su cabecera dice «Final v.2.2 May 2023» y cuyo historial llega a la 2.4, mayo de 2026). Contrastado el 2026-12-19 con el texto original:

- **Disclosed Vendors** (tipo 1, 3 bits; «This is a mandatory segment»): MaxVendorId de 16 bits, IsRangeEncoding de 1 bit (1 Range, 0 BitField), BitField de MaxVendorId bits o Range con NumEntries de 12 bits y, por cada RangeEntry, IsARange (1), StartOrOnlyVendorId (16) y EndVendorId (16, solo si IsARange=1). El texto dice que la sección «can be a variable length» y que el último ID indica «so that a decoder will know when it has reached the end»: el final del segmento lo marcan sus campos, no la longitud de la cadena.
- **Ejemplo oficial:** `CQSbk4AQSbk4ANwAAAENAwCgAAAAAAAAAAYgACPAAAAA.IDKQA4AAgAKAGQAygAAA.YAAAAAAAAAAA`. Decodificado a mano conforme a ese formato, el segmento disclosedVendors `IDKQA4AAgAKAGQAygAAA` da MaxVendorId 404, un rango 1-5, los únicos 100 y 404 (7 proveedores). Ocupa 120 bits; los campos consumen 99 y quedan 21 bits a cero.
- **Relleno:** el texto no define relleno de segmento ni bits de cola. El decodificador rechazaba cualquier cola de 6 o más bits, lo que era un error propio y no una regla de la especificación: el ejemplo oficial no se podía decodificar. La regla que se aplica ahora (decisión del proyecto, no literal de IAB) es: cola a cero de menos de 24 bits, es decir, un grupo de 3 bytes = 4 caracteres base64url. Se justifica porque los tres segmentos del ejemplo oficial ocupan un número entero de grupos de 24 bits (núcleo 264, disclosedVendors 120, PublisherTC 72). Una cola no nula o de 24 bits o más sigue siendo `trailing_data`.
- El segmento `allowedVendors` (tipo 2) no aparece en la especificación consultada. Se rechaza como `unknown_segment_type`; no se adivina su formato.
- Created y LastUpdated se conservan en crudo (`createdRaw`, `lastUpdatedRaw`). La unidad exacta no está fijada en el texto consultado.

Decisiones de implementación:

- Base64url sin relleno: `=` y cualquier carácter fuera de `A-Za-z0-9-_` producen `invalid_characters`. Cada segmento se decodifica por separado y se une con «.».
- Relleno final de menos de 24 bits y a cero (véase el punto «Relleno» de «Fuente de formato», arriba); cualquier otro resto es `trailing_data`.
- Versión 2 obligatoria; `isServiceSpecific` distinto de 1 es `service_specific_false`.
- Límites: cadena ≤ 8192 caracteres, ≤ 3 segmentos, MaxVendorId ≤ 65535. Los rangos se guardan como intervalos, no como listas de identificadores.
- La regla de finalidades 3 a 6 se aplica al núcleo y a PublisherTC (`incoherences`), sin convertirla en error.
- El resultado no incluye la cadena original (TJUE C-604/22).

- **API:** `__tcfapi` con `addEventListener`. `getTCData` queda obsoleto y no se usa como fuente principal. Se escucha el evento `useractioncomplete` y se contrasta la cadena persistida tras recargar.
- **Campos decodificados:** `purposeLegitimateInterests`, `vendorLegitimateInterests`, `consents`, `publisherRestrictions`, `disclosedVendors`, `PublisherTC`, `vendorListVersion`, `policyVersion`, `cmpId`.
- **Reglas de la cadena:**
  - `disclosedVendors` es obligatorio en las cadenas desde el 2026-03-01. Una cadena sin ese campo se marca como formato no válido.
  - Las finalidades 3 a 6 no admiten interés legítimo desde TCF 2.2. Una opción de interés legítimo en esas finalidades es un hecho que se marca como incoherente con el formato, no como dato válido.
- **Formatos:** validados y versionados. La lista no se basa en marcas de CMP. Un CMP desconocido con panel legible puede valer como evidencia visual si su semántica se interpreta (por ejemplo, controles «Me opongo»).
- **Sin confirmación visual**, el informe habla de «preferencias o señales registradas», no de preferencias mostradas.
- **Privacidad:** la cadena completa se decodifica en memoria. Solo se guarda el resultado estructurado. La cadena TCF completa puede ser dato personal (TJUE C-604/22) y no se publica ni se persiste.

## Candidato específico (pieza D)

Estado (2026-12-19): **parte pura implementada, sin conectar**. Módulos `apps/desarrollo-seguro/worker/src/public-audit-v2-li-candidate-*` (tipos, texto aprobado, validador de entrada fail-closed, decisión pura y su spec Vitest, 23 casos). La función recibe dos contextos limpios e independientes ya observados, el catálogo (pieza B) y la actividad tecnológica normalizada, y devuelve candidato o el nivel inferior. No lee el navegador, no se llama desde el flujo de observación, no toca el core ni el informe. Las pruebas cubren D1 y D2, los casos de proveedor, finalidad, tecnología, contexto no evaluable y entrada inválida, el determinismo y el texto literal (comparado con esta especificación).

Reglas implementadas:

- Por contexto: debe ser limpio. Hay correspondencia si la actividad catalogada (cookies, claves y endpoints que no son `technical_check`) pertenece a un único proveedor y a una única finalidad, esa finalidad es `individualized_tracking`, y la única opción LI activa del contexto tiene ese mismo proveedor y esa finalidad.
- Entre contextos: el par proveedor-finalidad debe ser idéntico y los identificadores de contexto distintos.
- Sin candidato: si algún contexto no es evaluable (no limpio, panel no leído, actividad no disponible, coincidencia ambigua en catálogo), el nivel inferior es «no evaluable». Si ambos son evaluables pero la correspondencia falla, el nivel inferior son los hechos separados, sin unirlos.
- Entrada inválida (forma, tipo, valor o campo no previsto): fail-closed, sin candidato, con motivo cerrado `invalid_input`. Los diagnósticos no repiten valores de entrada.
- El candidato devuelve el título aprobado, el texto del candidato aprobado (literal, sin cifras) y la versión del catálogo.

Decisiones propias de implementación, pendientes de confirmar por el desarrollador (no son requisitos aprobados):

1. **Vínculo de cada opción LI con proveedor y finalidad.** La pieza A solo produce semántica y estado. El módulo recibe el proveedor y la finalidad de cada opción ya resueltos (o `null`). Falta decidir cómo se resuelven en el flujo real (panel, catálogo u otra fuente). Hasta entonces, la pieza D no tiene entrada real.
2. **Finalidad de seguimiento.** Solo `individualized_tracking` puede formar candidato. La medición de audiencia (`audience_measurement`) no lo forma, aunque sea del mismo proveedor. Esto sigue la regla de Hotjar del catálogo, pero la spec no lo dice para medición en general.
3. **Tecnologías no catalogadas en el contexto.** Se ignoran para la correspondencia y no bloquean el candidato. Riesgo: una tecnología de otro proveedor sin catalogar en el mismo flujo no impide el candidato. Confirmar si debe bloquear.
4. **Varios productos del mismo proveedor y finalidad** cuentan como una sola correspondencia. Varias finalidades o proveedores en un contexto bloquean.
5. **Más de una opción LI activa en un contexto** bloquea el candidato, aunque solo una tenga tecnología vinculada. Esto deja la decisión conservadora; la alternativa sería publicar solo el par vinculado.
6. **Opción LI activa sin proveedor o finalidad identificados** bloquea el candidato.
7. **Nivel inferior.** Este módulo no calcula el nivel 2 (dos hechos independientes). Solo indica «hechos separados» o «no evaluable».
8. **Dos contextos.** La independencia se reduce a identificadores distintos y a la marca de contexto limpio que aporta quien llama. El módulo no verifica el origen de los datos.

## Candidato de discrepancia (pieza E)

Se activa cuando el panel visible y el estado técnico registrado no coinciden para el mismo proveedor o finalidad. Antes de publicarlo deben descartarse, con evidencia, los estados transitorios, las diferencias de ámbito y los casos de otro CMP.

- Texto aprobado (sección «Textos de publicación aprobados», D).
- No determina cuál de los dos estados gobierna el tratamiento efectivo.

## Evidencia

Se conserva, por cada observación:

- Fase (F0 a F3), instante monotónico, flujo y versión de la regla.
- Opciones LI: número, estado (activo, inactivo, no evaluable) y motivo.
- Proveedor y finalidad según el catálogo, solo si la correspondencia está validada.
- Cookies y almacenamiento: nombre y dominio, nunca valor.
- Peticiones de red: URL normalizada sin query ni fragmento, host, método, estado, tiempo e iniciador cuando exista.
- Resultado estructurado del decodificador TCF (pieza C).
- Capturas internas de la fase, durante **30 días** (dictamen #6). Se almacenan internas y no se publican.

No se publica ni se persiste:

- Cadenas TCF completas.
- Valores de cookies y de almacenamiento.
- Identificadores de usuario o de cliente, cuerpos de peticiones y parámetros identificativos.
- Direcciones IP.
- Capturas completas en el informe público.

Hecho simple: una observación basta, en contexto limpio. Candidato específico: dos contextos limpios independientes con la misma correspondencia (pieza D).

## Textos de publicación aprobados

Textos literales del dictamen #6. No se modifican sin nuevo dictamen. Ninguno de ellos contiene precepto sancionador ni cuantía.

**Título del bloque:** «Opciones de interés legítimo activas tras rechazar el consentimiento»

**Candidato específico (pieza D; requiere correspondencia de nivel 3):**

> Tras rechazar el consentimiento, se han observado opciones de interés legítimo activas asociadas a un proveedor y una finalidad de seguimiento para los que también se ha registrado actividad tecnológica. Esta coincidencia requiere una evaluación adicional de la relación entre las preferencias registradas y el tratamiento realizado. La observación no acredita por sí sola una infracción legal.

Solo puede escribirse «permanecen activas» si el estado previo y el posterior al rechazo son conocidos (ver «Fases de observación»).

**Hecho inicial (pieza A):**

> En el estado inicial del mecanismo de consentimiento se han observado una o más opciones de interés legítimo activadas por defecto. Este estado no acredita por sí solo la ejecución efectiva de los tratamientos asociados.

La expresión «por defecto» solo se usa cuando la observación se hizo en contexto limpio (F0 en un flujo nuevo, sin estado previo).

**Candidato de discrepancia (pieza E):**

> Se ha observado una discrepancia entre las preferencias mostradas por el mecanismo de consentimiento y el estado registrado técnicamente para el mismo proveedor o finalidad. No se ha determinado cuál de los estados gobierna el tratamiento efectivo. Esta observación no acredita por sí sola una infracción legal.

Citas internas, sin exponerlas en el texto publicado: artículo 22.2 LSSI; artículos 6.1.f y 21 RGPD; directrices del CEPD sobre banners de cookies, apartados 7 y 24.

## Publicación

Publicación automática permitida sin revisión humana solo si se cumplen **todas** estas condiciones:

- La regla está validada y versionada.
- El proveedor es inequívoco en el catálogo.
- El estado del CMP es fiable (formato validado o panel legible con semántica interpretada).
- La finalidad está documentada en el catálogo.
- La reproducción en dos contextos limpios independientes se ha cumplido (para candidatos).
- El texto está cerrado y versionado.

Si falta cualquiera, el hecho queda como «no evaluable» o pendiente de revisión humana. No se publica.

Presentación en el informe: cada hecho, candidato y su fase, en bloque propio. Los hechos no se suman ni se presentan como una cifra. Ningún hecho ni candidato de esta línea calcula cuantías.

## Criterios de aceptación

Pieza A (primera a implementar): hecho medido simple.

- A1. Un fixture con una opción LI activa en F0 produce un hecho medido de fase inicial, sin candidato.
- A2. Un fixture con una opción LI activa en F1 produce un hecho medido de fase tras rechazar. Los estados F0 y F1 quedan separados.
- A3. Un control «Me opongo» activado se interpreta como oposición ejercida. El mismo control desactivado se interpreta como interés legítimo activo.
- A4. Un panel no reconocido, o un estado ilegible, produce «no evaluable» con su motivo. Nunca se marca como inactivo.
- A5. Las peticiones que genera abrir el panel se registran en F3 y no se atribuyen al rechazo.
- A6. El texto de hecho inicial aparece literal y con «por defecto» solo en contexto limpio.
- A7. Sin catálogo ni TCF, el hecho no nombra proveedores ni finalidades.

Pieza B (catálogo):

- B1. Cada entrada tiene todos los campos definidos y fuente primaria.
- B2. Una tecnología no catalogada produce hecho técnico con finalidad «no evaluada» y sin candidato.
- B3. El catálogo de tecnologías no se mezcla con el de reconocimiento de proveedores (`privacy-tracker-curated-v1.ts` sin cambios).
- B4. Hotjar distingue cookies de comprobación de seguimiento individualizado; GTM y Matomo Cloud se tratan según su regla.

Pieza C (decodificador TCF 2.3):

- C1. Una cadena válida se decodifica en memoria y solo el resultado estructurado persiste.
- C2. Una cadena sin `disclosedVendors` se marca como formato no válido.
- C3. Una opción de interés legítimo en finalidades 3 a 6 se marca como incoherente con el formato.
- C4. Tras recargar, la cadena persistida se contrasta con F2 (`useractioncomplete` y `__tcfapi`).
- C5. Sin confirmación visual, el texto del informe usa «preferencias o señales registradas».

Pieza D (candidato específico):

- D1. Requiere nivel 3: proveedor, tecnología y finalidad coincidentes en el mismo flujo, con dos contextos limpios independientes.
- D2. Si falta una de las dos reproducciones, no se publica.
- D3. El texto es el aprobado, sin cuantía ni precepto.

Pieza E (candidato de discrepancia):

- E1. Solo se activa tras descartar estados transitorios, diferencias de ámbito y otros CMP.
- E2. El texto es el aprobado. No se indica qué estado gobierna el tratamiento.

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

1. **Spec (este documento).** Pendiente de aprobación del desarrollador.
2. **A. Hecho medido de opciones LI** (antes de elegir y tras rechazar; panel visible; sin catálogo ni TCF). Implementada detrás de bandera apagada (ver «Estado»). Sin dependencias.
3. **B. Catálogo de tecnologías y finalidades.** Independiente de A. Bloquea D. Implementada sin conectar (ver «Estado»).
4. **C. Decodificador TCF 2.3.** Independiente de A y B. Bloquea E y la lectura del estado guardado de la fuente 1.
5. **D. Candidato específico** (dos contextos limpios independientes). Depende de A y B. Parte pura implementada sin conectar (ver «Candidato específico (pieza D)»).
6. **E. Candidato de discrepancia.** Depende de A y C.
7. **Flujo de oposición del artículo 21 RGPD.** Línea futura, con entrevista propia. No se incluye en este troceo.

## Preguntas abiertas

Preguntas reales que no resuelven ni el dictamen #6 ni las respuestas anteriores:

1. **Estado inicial como candidato.** El dictamen #6 aprueba el hecho inicial, pero no un candidato sobre el estado inicial. Ampliarlo requiere validación del abogado (Q5). Bloquea solo esa ampliación.
2. **Formatos de CMP validados en la primera versión.** No se ha decidido qué formatos TCF o paneles se validan primero. Bloquea la pieza C y la fuente 1.
3. **Entradas iniciales del catálogo.** La semilla actual solo contiene Google Analytics, con fuente ya citada en el repositorio. Falta aprobar las demás tecnologías (Hotjar, Meta, etc.) y confirmar la exclusión de Matomo Cloud. Ninguna de ellas bloquea la pieza B, pero sí su ampliación.
4. **Opciones solo visibles tras abrir el panel.** Si las opciones LI solo aparecen al abrir el panel, no está decidido si se registran como hecho «antes de elegir» o solo en F3. Bloquea la pieza A en ese caso.
5. **Prioridad entre fuentes.** Q2 coloca el estado guardado como fuente principal, pero no dice si el panel debe leerse igualmente en CMP de formato conocido. Bloquea el orden de lectura de la pieza C.
6. **Responsable del catálogo.** La revisión trimestral se recomienda, pero no se ha asignado a nadie ni se ha decidido su periodicidad real.
7. **Retención de los hechos estructurados.** El dictamen fija 30 días solo para las capturas internas. No se ha decidido cuánto tiempo se conservan los hechos y resultados estructurados.
