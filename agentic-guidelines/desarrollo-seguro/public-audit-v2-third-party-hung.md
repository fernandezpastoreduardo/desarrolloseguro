# Observación V2: tercero colgado (mac/tercero, pasos 2 y 3)

Estado: **especificación de los pasos 2 y 3**; el paso 1 (observación en el worker) está descrito en [`public-audit-v2-observation-causes.md`](public-audit-v2-observation-causes.md), sección «Tercero colgado». Decisiones del desarrollador (a, b y c de la consulta de 2026-12-25) y del coordinador. Relacionado con [`public-audit-v2-single-score.md`](public-audit-v2-single-score.md) (cobertura de la nota) y con [`public-audit-v2-browser-load-complete.md`](public-audit-v2-browser-load-complete.md).

## 1. Problema

Un servicio de tercero que no responde (por ejemplo, un gestor de consentimiento o una red publicitaria) deja la carga incompleta. Hoy la etapa de consentimiento queda `indeterminate` por `page_load_incomplete` y el informe queda incompleto, aunque el fallo no sea del sitio auditado ni de nuestro motor.

## 2. Reglas (paso 2)

1. **Cuándo aplica.** La observación lleva `loadHungThirdParty` en la carga que sigue incompleta tras el único reintento en carga limpia (paso 1). Su valor es la lista de hosts de los terceros que no respondieron: entre 1 y 5, únicos, solo nombre de host (sin ruta, sin consulta, sin puerto). El validador lo rechaza en una carga completa, en una observación fallida o con cualquier otro valor.
2. **El informe termina.** La etapa de consentimiento se publica `indeterminate` con el motivo cerrado nuevo `third_party_unresponsive` y el campo opcional `unresponsiveThirdParties` (la lista de hosts, hasta 5). El motivo cuenta como etapa concluida: la observación esencial es completa y el informe `complete`. No se exige la lectura posterior al rechazo.
3. **Lo observado cuenta con normalidad.** Cookies, claves y peticiones de terceros que sí se vieron se publican y restan como siempre.
4. **Lo que solo se afirma por ausencia queda «No evaluado», nunca superado.** Con un tercero colgado, ni «no hay seguimiento» ni «no hay aviso» se acreditan: el aviso se trata como no determinado y las cargas no se consideran concordantes para ausencia. Los controles cuya medida exige la carga completa (L1, L2, P2 y P4) ya salen «No evaluado» por `browserLoadComplete: false`. P1 y P3, cuya medición de identificadores puede existir sin carga completa, tampoco salen «superados» sin hallazgo; lo acreditado sigue restando.
5. **Sin tope 39.** Un aviso ausente con un tercero colgado no activa el tope 39 (`no_notice_non_exempt_cookies`): el tercero colgado puede ser el propio gestor de consentimiento. Tampoco se acredita la ausencia en L3.
6. **Nota y cobertura.** La nota sigue las reglas de cobertura de `public-audit-v2-single-score.md`: los controles «No evaluado» no entran en el denominador y la nota queda provisional según esas reglas. Esta marca no bloquea la nota por sí sola.
7. **Si lo que cuelga es del propio sitio**, no se marca: sigue siendo carga incompleta (`page_load_incomplete`, o `observation_truncated` cuando sin evento `load` la captura del documento queda además truncada por plazo, que tiene precedencia).

## 3. Saltos que cruza la marca

La marca y los hosts viajan por todos estos saltos; cada uno tiene prueba (modelo: `public-audit-v2-browser-run-flags.spec.ts`):

1. Observación (`observePublicAuditV2BeforeChoice`) y validador.
2. Ejecutor y coordinador: la observación cruza la salida cerrada del ejecutor y la respuesta del coordinador.
3. `parseProcessorResult` y el procesador (`public-audit-v2-browser-processor.ts`).
4. Adaptador de la etapa de consentimiento (`ConsentStageLoadInput.hungThirdPartyHosts`) y decisión.
5. Agregado del informe (`public-audit-baseline-aggregate-v2.ts`): la etapa concluida completa el run.
6. Core: el motivo y `unresponsiveThirdParties` en el campo publicado `consentStage`.
7. Web: texto de la etapa de consentimiento.

El reintento en carga limpia recorre las mismas fases de progreso: el ejecutor escribe cada fase una sola vez (también en el reintento por 429/503), porque el worker rechaza una secuencia repetida y perdería la observación entera.

## 4. Texto (paso 3)

Texto llano para el informe, **provisional** y en la lista de [`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md):

> (tras el texto común de «No concluyente») Mientras cargaba la página, el servicio «{dominio}» no respondió durante más de 10 segundos, ni al repetir la carga. (Con varios: «los servicios «a», «b» no respondieron…».)
>
> Un servicio externo no respondió y, por ello, no se ha podido comprobar si el sitio muestra un aviso de cookies ni si instala seguimiento antes de que el visitante elija. Lo que sí se detectó se ha tenido en cuenta. Es un problema de ese servicio en ese momento, no un hallazgo sobre el sitio.

El dominio sale del campo `unresponsiveThirdParties` del informe, que lleva solo nombres de host.

## 4 bis. Nota sobre «lo observado cuenta con normalidad»

Los hallazgos de seguimiento antes de elegir se acreditan con las reglas vigentes (dictamen 45): sin aviso, o con aviso visible y orden concordante. Con un tercero colgado el aviso queda «no determinado», de modo que la tecnología instalada antes de elegir se publica como hecho observado, sin acreditarse como incumplimiento. Esto no es una regla nueva: es la que ya se aplica a un aviso no determinado.

## 5. Criterios de aceptación

1. Banco local con tres casos: tercero colgado que es el gestor de consentimiento, uno de publicidad y uno que responde al segundo intento. En los dos primeros el informe termina con `third_party_unresponsive`, los hosts publicados, sin tope 39 ni L3 superado; en el tercero, la carga es normal.
2. Un sitio propio colgado sigue siendo carga incompleta (motivo según §2.7) y no lleva la marca.
3. Prueba de recorrido de la marca y los hosts por ejecutor, coordinador, worker, `parseProcessorResult` y core.
4. Informes anteriores (sin el motivo ni el campo) siguen validando.

El banco de 1 y 2 está en `public-audit-v2-browser-wiring.integration.spec.ts` (Chromium real, con el paso de rechazo y la medición sin cookies encendidos, fixtures en loopback). No cubre la etapa de rendimiento, la lectura real de la política de cookies, el coordinador con contenedores ni la persistencia.
