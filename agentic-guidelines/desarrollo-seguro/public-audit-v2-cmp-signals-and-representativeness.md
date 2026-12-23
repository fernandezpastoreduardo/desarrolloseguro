# Señales del gestor de consentimiento y representatividad de la observación (V2)

Estado: **especificación de planificación (no implementada)**. Fecha: 2026-12-23. Norma 6 de `AGENTS.md`: sin código de producto hasta acordar el plan. Documentación de planificación de una parte grande y nueva (norma 34).

Fuentes que gobiernan esta especificación:

- Dictamen #20 (2026-12-23) sobre declaraciones del CMP, cookies del gestor y observación geográfica (Consulta 15). Prevalece por la norma 32. Copia de trabajo en el escrito del abogado; sus literales se recogen aquí.
- Dictamen #10 (2026-12-21), [`legal-dictamen-no-notice-cookies.md`](legal-dictamen-no-notice-cookies.md): ausencia de aviso más cookies no exentas, regla A en su modalidad cualificada, tope 39 y textos.
- Dictamen #16 (2026-12-22), [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md): motivos «No concluyente», efecto cero y provisionalidad.
- Especificación de ausencia de aviso, [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md).

## 0. Decisiones registradas

- **Ubicación de la observación (sustituye la decisión previa).** Decidido por el abogado (dictamen 20), sustituye a la decisión previa: la constante `PUBLIC_AUDIT_V2_CAPTURE_LOCATION = "EU"` no basta para acreditar la ausencia. Antes de publicar una ausencia debe verificarse la representatividad del origen de red (sección B). Esto sustituye:
  - Q1 de [`public-audit-v2-mvp-integration.md`](public-audit-v2-mvp-integration.md), sección 9 («no se mide la IP de salida en el MVP»);
  - E6 de [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) cuando afirma que la ausencia vale solo para la UE declarada, sin verificación. Un aviso que solo aparece a otras regiones sigue sin bajar a incompleto por sí mismo, pero la ausencia solo se acredita con origen verificado.
- **Declaración del CMP (decidido por el abogado, dictamen 20).** Una declaración del CMP de que no procede recabar consentimiento no es excepción legal, no acredita que las cookies sean técnicas, no invalida evidencias independientes y no demuestra por sí sola la inexistencia de mecanismo visible. No es causa automática de indeterminación ni de tope.

## A. Lectura de las señales del CMP Didomi

### A.1 Inicialización y alcance

- Fuente: el SDK Web de Didomi, leído en la página ya cargada, **solo lectura**. No hace clic, no escribe en la página, no lee cookies ni almacenamiento. Mismo principio que el extractor de aviso actual (`public-audit-v2-notice-snapshot-capture.ts`).
- Las llamadas a la API se hacen **dentro de `didomiOnReady`** (regla general de la documentación oficial de Didomi, referencia de la API). Si el SDK no queda listo dentro del presupuesto de observación, la señal es «no disponible» y no se publica nada sobre ella.
- No se instala ninguna dependencia. El lector usa solo la API ya presente en la página, sin cargar scripts del proveedor.

### A.2 Señales y su significado

Verificación de nombres, 2026-12-23, en la documentación pública de Didomi (referencia de la API y página de métodos obsoletos):

| Señal | Estado en la documentación | Uso en esta especificación |
|---|---|---|
| `isConsentRequired()` | **Obsoleta**. Reemplazo: `getCurrentUserStatus().regulation`. | No es fuente. No se usa para publicar nada, ni como auxiliar. Si el SDK la expone, se ignora y se registra solo el recuento en diagnóstico interno. |
| `getCurrentUserStatus().regulation` | Vigente. Valores documentados: `GDPR`, `CCPA`, `CPRA`, `NONE`. | Fuente primaria de «regulación activa». `NONE` significa que el SDK no identifica regulación activa en esa sesión (dictamen 20, variante 2). |
| `shouldUserStatusBeCollected()` | Vigente (sustituye al antiguo `shouldConsentBeCollected`). Devuelve booleano. | Fuente de «no es necesario solicitar preferencias en este momento» (dictamen 20, variante 3). `false` puede deberse a decisiones previas; con perfil limpio se interpreta solo en combinación (A.3). |
| `gdprApplies` | **No aparece en la API del SDK** de Didomi. Es un campo del marco TCF (`__tcfapi`). | No es señal de Didomi. Su valor `false` **no determina estado ni provoca exclusión automática**: si la salida a España de la sesión queda acreditada, la evaluación continúa; si el origen no es verificable, el resultado es «No concluyente»; `undefined` o SDK no inicializado no se interpreta como `false` (dictamen 21, L5). Nunca se publica como exención ni como ausencia de obligación (dictamen 20, sección 1.2). |

Interpretación obligatoria de cada señal según la documentación del proveedor, con el SDK correctamente inicializado. Cualquier campo no documentado se trata como ausente.

### A.3 Combinaciones que activan cada literal

Una lectura válida requiere que las señales se lean en la **misma** llamada dentro de `didomiOnReady`, con el perfil limpio del escenario. Los literales de la sección 3 del dictamen 20 se publican solo con estas combinaciones:

| Combinación observada | Literal publicable |
|---|---|
| `regulation = NONE` **y** `shouldUserStatusBeCollected() = false` | Variante 1: «...indicó que no era necesario recabar consentimiento para esta sesión...» |
| `regulation = NONE` y `shouldUserStatusBeCollected()` no disponible | Variante 2: «...no identificó ninguna regulación activa para esta sesión.» |
| `shouldUserStatusBeCollected() = false` y `regulation` distinto de `NONE` | Variante 3: «...indicó que no era necesario solicitar las preferencias del usuario en ese momento.» |
| Cualquier otra combinación, lectura incompleta o valores contradictorios | **No publicar** interpretación alguna |

La combinación de la variante 3 con perfil limpio es poco habitual y puede deberse a decisiones previas; por eso es la más sensible (pregunta de producto P3, sección D).

### A.4 Evidencia mínima interna

Para cada lectura se registra, solo en evidencia interna y nunca en el informe publicado:

- identificación del CMP (proveedor y versión de la API leída, sin valores de consentimiento);
- nombre de la función o propiedad leída y valor devuelto (booleano o código cerrado);
- momento de la lectura respecto a la carga (`load` + milisegundos) y estado de inicialización del SDK (listo / no listo / tiempo agotado);
- condiciones geográficas verificadas (resultado de la sección B);
- referencia documental de cada señal (URL oficial de la sección A.2).

No se guardan tokens, cadenas de consentimiento (`euconsent-v2`, `didomi_dcs`), cookies, URLs completas ni textos de la página. Mismo criterio E7 de la especificación de ausencia.

### A.5 Contrato de datos (core)

Propuesta de campo opcional nuevo del informe publicado, con lista cerrada y sin texto libre, siguiendo el patrón de `consentStage` (`apps/desarrollo-seguro/core/src/public-audit-published-consent-stage-v2.ts`):

- `cmpStatement`: opcional. Ausente en informes anteriores y cuando no hay lectura válida.
- Forma exacta: `{ provider: "didomi", statement: "not_required" | "no_regulation" | "collection_not_required" }`.
- `not_required` corresponde a la variante 1, `no_regulation` a la 2 y `collection_not_required` a la 3.
- El texto se renderiza en la web desde la clave cerrada, con el literal del dictamen. El core no contiene texto, URL, token ni cadena de consentimiento.
- La validación exige claves exactas y valores de las listas cerradas. Cualquier otra forma lanza error, igual que `parseOptionalPublishedConsentStageV2`.

### A.6 Publicación de la información atribuida

- Título: «Estado comunicado por el gestor de consentimiento».
- Se muestra como **información atribuida al gestor**, nunca como determinación jurídica de DesarrolloSeguro.
- Los literales son los del dictamen 20, sección 3, con su advertencia de naturaleza declarativa en ambas variantes.
- Sin efecto en la puntuación por sí misma. Su presencia no cambia `consentStage`, no crea tope y no sustituye a los hallazgos de los dictámenes 10 y 16.
- No se interpreta como intencionalidad, elusión ni exención.

### A.7 Reglas de señal ambigua

- Señal no disponible, SDK no listo, valor fuera de la lista documentada, lectura no concordante entre dos cargas o combinación no contemplada en A.3: **no publicar** la declaración.
- La ambigüedad de la declaración del CMP no cambia el resultado de la observación de cookies ni del aviso. Solo impide publicar esa atribución.
- Si la lectura del CMP falla, el informe lo registra solo en diagnóstico interno.

### A.8 Efecto en la puntuación

Ninguno. La declaración del CMP no suma penalización, no aplica tope 39 ni 50 y no es un motivo «No concluyente» por sí sola. Los topes de los dictámenes 10 y 16 siguen dependiendo solo de las evidencias independientes (cookies no exentas, mecanismo visible, reconocimiento visual Luna).

## B. Representatividad de la observación

### B.1 Por qué hace falta

El dictamen 20 exige que el escenario sea representativo del acceso definido por la metodología antes de acreditar una ausencia. Didomi puede aplicar regulaciones y avisos distintos según la IP y puede responder de forma diferente a herramientas de medición automatizadas. Por eso el origen debe verificarse independientemente del CMP.

### B.2 Estado actual del sistema

- `PUBLIC_AUDIT_V2_CAPTURE_LOCATION = "EU"` (`worker/src/public-audit-v2-notice-two-loads-compare.ts`) es un **supuesto del MVP**, no una medición (Q1 de `public-audit-v2-mvp-integration.md`). Esto queda sustituido por la decisión del abogado.
- El navegador de observación sale por el proxy de egreso de la ejecución (`privacy-egress-proxy`), y el servidor de producción sale por España según la configuración de la infraestructura de egreso (`doc/internal-audit-egress-runbook.md`, sección 2: la dirección remota esperada es la del proxy público). La IP concreta no se repite en esta especificación.
- El contexto del navegador fija `locale: es-ES` y `timezoneId: Europe/Madrid` en otros observadores (`privacy-browser-observer.ts`, `privacy-vendor-controls-observer.ts`). El dictamen 20 dice que **no bastan** idioma, zona horaria, dominio `.es`, geolocalización artificial ni la declaración territorial del CMP. Esos valores se mantienen como configuración del navegador, pero no cuentan como prueba de representatividad.

### B.3 Fuente de verdad propuesta (sin servicios externos y sin instalar dependencias)

Tres elementos, todos propios:

1. **Registro de salidas declaradas por el operador.** Configuración versionada en el repositorio (o en la configuración de despliegue) con las direcciones de salida pública de la infraestructura de egreso de producción, la fecha de verificación y la fuente documental de esa asignación (contrato del proveedor de hosting o de conectividad). La pertenencia a España se acredita con esa fuente, no con una base de datos de geolocalización.
2. **Comprobación en tiempo de ejecución de la salida.** Antes de las cargas, el proxy de egreso consulta un endpoint **de primera parte** de DesarrolloSeguro que devuelve la IP de origen tal como la ve el servidor. La respuesta se compara con el registro del punto 1. El endpoint no recibe datos personales del usuario, ni cookies, ni texto de la página.
3. **Resultado, sin dato bruto.** Solo se conserva el resultado (`matched`, `mismatched`, `unverifiable`), la fecha y la versión del registro. La IP no aparece en el informe publicado ni en evidencia persistente.

Descartado: servicios de geolocalización de IP de terceros (transmitirían la IP a un proveedor externo sin autorización y añadirían dependencias o cookies, normas 9 y de privacidad). Descartado: usar la IP de un navegador de usuario. Descartado: aceptar la geolocalización declarada por el CMP.

### B.4 Estados de representatividad

| Estado | Significado | Efecto |
|---|---|---|
| `verified_declared_origin` | La salida coincide con el registro declarado de España y el sondeo se completó. | Se puede acreditar ausencia, sujeto a las demás condiciones. |
| `origin_differs` | La salida observada no coincide con el registro declarado. | «No concluyente» (ver B.6). |
| `origin_unverifiable` | El sondeo falló, no hubo respuesta o el registro no tiene entrada válida. | «No concluyente» (ver B.6). |

### B.5 Comportamiento diferenciado para automatizados

- **No cuenta** el uso de Playwright ni de Chromium headless por sí solo. Es la herramienta de medición y no prueba nada sobre la web.
- **Cuenta** una evidencia concreta de diferencia de comportamiento. Criterio propuesto, verificable y sin evasión: dentro de la misma ejecución, dos cargas idénticas salvo la cadena de user agent (la de la auditoría declarada y la de un navegador de escritorio estándar declarado también en el informe), con diferencia observable en el estado de aviso o en las señales del CMP (A.2).
- **Cuenta** también una configuración documentada del propio CMP que exima o distinga a agentes automatizados, citada con su fuente oficial. Se valora caso a caso (pregunta legal L2).
- `navigator.webdriver` u otros marcadores de automatización se registran solo como diagnóstico interno. Por sí solos no bastan.
- La auditoría no cambia su identidad para evadir controles. El user agent usado queda declarado en el informe. (Ver pregunta de producto P4 y legal L2.)

### B.6 Textos «No concluyente» y mapeo

Literales del dictamen 20, sección 4:

- **Origen distinto del previsto** (`origin_differs`; literal del motivo C1 cuando está acreditado): «La observación se realizó desde una ubicación geográfica distinta de la prevista para el análisis. No se ha podido determinar si el sitio presenta el mismo comportamiento a los usuarios que acceden desde España.»
- **Origen no verificable** (`origin_unverifiable`; literal del motivo C1 cuando no está acreditado): «No se ha podido confirmar que la observación se realizara desde la ubicación geográfica prevista para el análisis.»
- **Comportamiento diferenciado para automatizados** (solo con evidencia concreta de B.5; nuevo motivo cerrado propuesto `automation_conditions_observed`): «Se han identificado condiciones de navegación automatizada que podrían afectar a la presentación del mecanismo de consentimiento. No se ha podido determinar si el resultado es representativo de una sesión ordinaria de usuario.»

Mapeo al contrato publicado: los dos primeros usan `location_not_declared` (motivo ya existente, C1 de dictamen 16, con literal según el caso). El tercero requiere ampliar `PUBLISHED_CONSENT_STAGE_MOTIVES_V2` en core y la copia de la web, con su paridad de pruebas.

### B.7 Efecto

- Sin representatividad acreditada, la penalización propia de esta comprobación es 0.
- No se aplica tope 39 ni 50 basándose solo en esa sesión.
- Se mantienen los hallazgos independientes válidos (por ejemplo, cookies no exentas instaladas antes de elegir, registradas con instrumentación determinista).
- El dictamen queda provisional cuando corresponda, según el dictamen 16.
- Para elevar a hallazgo acreditado hay que repetir la comprobación en condiciones representativas.

### B.8 Requisito previo a acreditar la ausencia

Antes de acreditar la **ausencia** de mecanismo visible (estado `absent`, sección 3.3 de `public-audit-v2-no-notice-cookies.md`), se verifica expresamente, en este orden:

1. representatividad del origen (`verified_declared_origin`);
2. ausencia de condiciones de automatización diferenciadas (B.5);
3. solo después, las condiciones de E1 a E8.

Si 1 o 2 no se cumplen, la ausencia queda «No concluyente» con el texto correspondiente. No se confía en la declaración del CMP para ninguno de los dos puntos.

## C. Criterios de aceptación y plan en tareas pequeñas

### C.1 Criterios de aceptación

- CA1. Las señales de Didomi se leen solo dentro de `didomiOnReady`, en modo solo lectura, con presupuesto de tiempo; sin lectura, la señal es «no disponible».
- CA2. `isConsentRequired` no alimenta ninguna publicación; `gdprApplies` nunca se publica como exención.
- CA3. Cada literal de A.6 se publica solo con la combinación exacta de A.3; cualquier otra combinación no publica nada.
- CA4. La declaración del CMP no cambia `consentStage`, no crea tope y no es causa de «No concluyente».
- CA5. `PUBLIC_AUDIT_V2_CAPTURE_LOCATION` deja de ser una constante supuesta: la ubicación del informe es el estado de representatividad medido (B.4).
- CA6. Ninguna IP, token, cookie, cadena de consentimiento ni texto de página aparece en el informe, en logs persistentes ni en evidencia publicada.
- CA7. No hay llamadas a servicios de geolocalización de terceros ni dependencias nuevas.
- CA8. La ausencia no se acredita sin B.8 completo.
- CA9. Los literales son los del dictamen 20 y pasan el parser real de consecuencias legales de la etapa.
- CA10. Pruebas: unitarias de cada módulo puro (lector de señales, mapeo de combinaciones, comparador de origen, mapeo de motivos), integración del orquestador de la etapa en orden y un recorrido completo con fixtures de página Didomi en un entorno local, sin red externa.

### C.2 Plan en tareas pequeñas (norma 17), con dependencias

1. **T1. Registro de salidas declaradas.** Configuración versionada de salidas de producción con fuente documental y fecha; validación de su formato. No depende de nada.
2. **T2. Endpoint de primera parte de origen.** Respuesta mínima con la IP de origen; sin datos del usuario; pruebas de contrato. Depende de T1 solo en su consumo, no en su implementación.
3. **T3. Sondeo de origen en el proxy de egreso.** Consulta a T2 antes de las cargas y devuelve `verified_declared_origin` / `origin_differs` / `origin_unverifiable`. Depende de T1 y T2.
4. **T4. Ubicación medida en la etapa de consentimiento.** Sustituir la constante `"EU"` por el estado de T3 en el orquestador y en la entrada de decisión; mapear los literales C1. Depende de T3. Requiere actualizar las pruebas que fijan `"EU"` en la misma tarea (norma 31).
5. **T5. Lector de señales Didomi (puro).** Parser de las señales de A.2 con combinaciones de A.3 y reglas de A.7; pruebas con fixtures. No depende de nada; puede hacerse en paralelo a T1-T4.
6. **T6. Campo `cmpStatement` en core y copia web.** Lista cerrada, parser, literales y pruebas de paridad. Depende de T5.
7. **T7. Captura de señales Didomi en el navegador.** Lectura dentro de `didomiOnReady` con presupuesto, sin escritura. Depende de T5 y de la ventana de observación existente.
8. **T8. Comparación de user agent (B.5).** Carga adicional declarada, comparación y motivo `automation_conditions_observed`. Depende de T4 y de la decisión P4. Puede aplazarse sin bloquear T1-T7.
9. **T9. Ausencia condicionada (B.8).** Acoplar la comprobación de representatividad y automatización a la acreditación de `absent`. Depende de T4 y de T8 (o de su aplazamiento explícito).
10. **T10. Recorrido completo.** Un informe end-to-end con fixtures locales, en orden, con evidencia por etapa. Depende de T1-T9 que apliquen.

Cada tarea incluye su documentación en el mismo commit (norma 34) y se ejecuta con subagentes Haiku según el reparto de trabajo de `AGENTS.md`.

## D. Preguntas abiertas

### D1. Preguntas de producto (una por línea, con recomendación)

P1. ¿Confirmas que la salida de producción está en España y qué fuente la acredita (contrato de hosting o de conectividad)? Recomendación: registrar la salida en configuración con esa fuente y fecha (T1).

P2. ¿Autorizas un endpoint de primera parte de DesarrolloSeguro que devuelva la IP de origen tal como la ve el servidor, sin datos del usuario, para verificar la salida? Recomendación: sí (T2), porque evita terceros y no toca datos personales.

P3. ¿Aceptas que la variante 3 («no era necesario solicitar las preferencias en ese momento») solo se publique con la combinación de A.3 y que cualquier otra combinación no publique nada? Recomendación: sí; es la variante más sensible y la combinación mínima evita interpretar decisiones previas.

P4. ¿Autorizas una segunda carga con un user agent de escritorio estándar declarado en el informe, solo para detectar diferencias de comportamiento y nunca para evadir controles? Recomendación: sí, con la declaración visible; aumenta el coste de observación en una carga.

P5. ¿Aceptas un motivo nuevo cerrado `automation_conditions_observed` para el texto de comportamiento diferenciado? Recomendación: sí; es el único mapeo que evita publicar ese texto como motivo genérico.

P6. Si el sondeo de origen no se completa, ¿la comprobación queda «No concluyente» y no se acredita ausencia en ninguna circunstancia? Recomendación: sí, es la regla de B.4 y del dictamen 20.

P7. ¿La declaración del CMP se muestra en el informe publicado o solo en evidencia interna? Recomendación: en el informe publicado con el literal atribuido (A.6), porque el dictamen la publica como información atribuida.

P8. ¿Debe cubrirse también la representatividad desde fuera de España? Recomendación: no en este alcance; el informe declara la ubicación de España y la comprobación fuera de ella queda fuera.

P9. ¿Confirmas que `isConsentRequired` no debe usarse ni como auxiliar aunque el SDK siga exponiéndola? Recomendación: sí; está obsoleta en la documentación de Didomi.

### D2. Dudas jurídicas para una próxima consulta

L1. ¿La combinación de regulación `NONE` con `shouldUserStatusBeCollected() = false` debe corresponder al literal de «no requiere consentimiento» (variante 1), o solo puede publicarse como «sin regulación activa» (variante 2)? Hace falta respuesta porque cambia el texto publicado.

L2. ¿Es admisible declarar en el informe el user agent de la auditoría y una segunda carga con user agent estándar para detectar diferencias, sin que sea un intento de evadir controles? Hace falta respuesta por la regla de no evasión.

L3. ¿Una configuración documentada de Didomi que exima a agentes automatizados debe contar como evidencia de representatividad o de no representatividad, y con qué formulación?

L4. ¿Puede acreditarse la representatividad con el registro de salidas declaradas (T1) y la comprobación propia (T2), o exige una fuente de atribución de IP de terceros? Hace falta respuesta antes de acreditar ausencia.

L5. ¿El campo `gdprApplies` (TCF) con valor `false` debe tratarse siempre como no evaluable, sin publicar nada, como se propone en A.2?

> **Respuesta del abogado (dictamen 21, L5): decidido por el abogado, sustituye a la decisión previa.** `gdprApplies=false` no determina estado. Con salida a España acreditada, la evaluación continúa; con origen no verificable, «No concluyente»; `undefined` o SDK no inicializado no se interpreta como `false`. Se elimina la exclusión automática que proponía A.2. Literal permitido: «El gestor de consentimiento comunicó, mediante la interfaz TCF, que consideraba que el Reglamento General de Protección de Datos no era aplicable a la sesión analizada.» con el descargo L1.

L6. ¿Qué tratamiento corresponde a las cookies de Didomi no clasificadas en el dictamen 20 (`didomi_dcs`, `euconsent-v2`)? El dictamen solo clasifica `didomi_token`.

L7. ¿La fuente documental de la asignación de salida (contrato de hosting) basta como prueba de «España» o hace falta una certificación de la IP por el proveedor?

## E. Referencias

- Documentación pública de Didomi consultada el 2026-12-23: página de métodos obsoletos del Web SDK (`reference/api/deprecated.md`) y referencia de la API (`reference/api.md`). Se confirman `isConsentRequired` obsoleta con reemplazo `getCurrentUserStatus().regulation`, `shouldUserStatusBeCollected` vigente y valores `GDPR`, `CCPA`, `CPRA`, `NONE`. No se confirmó `gdprApplies` en la API del SDK. Esta referencia debe volver a verificarse al implementar T5.
- Dictamen #20 (2026-12-23), #10 (2026-12-21) y #16 (2026-12-22), citados arriba.
