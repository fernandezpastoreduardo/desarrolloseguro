# V2: dimensión Transparencia

Estado: **APROBADA** por el desarrollador (2026-12-24, aprobación recibida a través del coordinador) · **implementación en curso** (encargo del 2026-12-25, recibido a través del coordinador), por piezas pequeñas (norma 17 de [`AGENTS.md`](../../AGENTS.md)). Lo hecho y lo pendiente figura en «Estado de la implementación».

Fuentes de decisión:

- Entrevista de requisitos con el desarrollador (cerrada el 2026-12-24). Sus decisiones están en «Decisiones del desarrollador».
- Dictámenes #4, #6, #7 y #8, recogidos en [`public-audit-v2-abusive-practices.md`](public-audit-v2-abusive-practices.md) y [`public-audit-v2-legitimate-interest-options.md`](public-audit-v2-legitimate-interest-options.md).
- Dictamen #34, apartado E1 (consulta del 2026-12-24): los mismos hechos no se penalizan dos veces.
- Puntuación: [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md), secciones «Dictamen #13» y 16.

Por decisión del desarrollador, los umbrales y los textos de esta dimensión **no se consultan al abogado**: los propone el agente y los aprueba el desarrollador. No cambia `/app/`, la auditoría privada ni V1.

## Decisiones del desarrollador

1. La dimensión Transparencia mide la **forma**: políticas publicadas y accesibles, claridad del consentimiento, identificación del responsable, y lista de terceros y cookies declarada.
2. Penaliza los diseños que empujan a aceptar, las políticas abusivas y el exceso de socios.
3. Señales de la versión 1: rechazar es más difícil que aceptar (2 clics o más, casillas premarcadas, rechazo oculto o débil), «paga o acepta», número de socios desproporcionado o socios sin finalidades, y política sin información esencial.
4. El informe muestra la lista agregada y sin repeticiones de la información que el conjunto de socios declara recoger, atribuida y sin inventar nada.
5. Fuentes: la declaración del CMP o TCF del propio sitio y la lista oficial de proveedores TCF (GVL). El texto de la política **no se lee** por ahora.
6. La nota resta desde 100 con techos por familia. Una señal no medida no resta y baja la cobertura (nota provisional).
7. **Peso cero** en la evaluación global al inicio, como Accesibilidad.
8. Sin doble cómputo con Privacidad ni con Cumplimiento legal. La comparación entre lo declarado y lo observado se queda en esas dimensiones.
9. Presentación: resumen en lenguaje llano arriba y detalle plegable, legible a 390 y 1440 px por una persona sin conocimientos.

## Decisiones posteriores (2026-12-24, recibidas a través del coordinador)

Sustituyen, donde difieran, a las decisiones anteriores.

10. Solo lo declarado. No se listan sexo ni poder adquisitivo salvo que sean categorías TCF declaradas.
11. La lista de proveedores TCF se lee **solo de la copia que cargue el CMP del sitio**. Sin descarga propia ni licencia externa. Si no es legible, las señales que dependen de ella quedan «no medida».
12. «Política sin información esencial» queda sin medir.
13. **No se publican nombres de socios**, solo recuentos y categorías, mientras no haya otra decisión.
14. El número de socios **no penaliza** hasta tener datos: solo se informa. Esto suspende esa parte de las decisiones 2 y 3.
15. Aprobado: la nota mínima actual es 15 (techos que suman 85, sin puntos por número de socios).
16. Aprobado: sin nombres de socios, solo recuentos y categorías.
17. Aprobado: la nota de la dimensión se muestra con el aviso «No cuenta en la nota global todavía».
18. (2026-12-25, encargo recibido a través del coordinador) No se usaba la GVL, tampoco la copia que cargue el CMP. **Sustituida por la decisión 20.**
19. (misma fecha) La dimensión tiene bandera propia, apagada.
20. (2026-12-25, **decisión del usuario**, comunicada por la central) Se lee **la copia de la GVL que carga el propio sitio auditado**. Condiciones: no la descargamos nosotros; no se guarda ni se redistribuye; se publican solo recuentos y categorías, sin citar la lista. Vuelve a regir la decisión 11. **Duda de licencia conocida y no resuelta:** no consta permiso para que un no participante use ni republique datos derivados de la lista (sección «GVL», puntos «Sin confirmar» 1 y 2).
21. (2026-12-25, decisión del usuario, comunicada por la central) **El exceso de socios tras un aviso engañoso sí cuenta** en Transparencia (peso cero). Cambiará la decisión 14 en ese caso. **Sin aplicar:** faltan el umbral de «exceso», los puntos y el techo, y qué señales hacen «engañoso» un aviso. Hasta tenerlos, `TR-C1` sigue siendo informativo.
22. (misma fecha y origen) **Pagar para rechazar no resta en Cumplimiento legal.** Esta dimensión no cambia Legal.
23. (2026-12-25, decisión del usuario, comunicada por la central) **Socios declarados:** hasta 250 no resta (se muestra); más de 250 resta 10; más de 500, 20; más de 800, 30. Se suma a las prácticas que empujan a aceptar (rechazar cuesta más, se ve menos o hay que pagar). Sustituye a las decisiones 14 y 21. El techo conjunto lo fija la decisión 25.
24. (misma fecha, dictamen #43 comunicado por la central) Los umbrales 250/500/800 son **criterio interno del método y nunca se presentan como límite legal**. No se compara con la media en pantalla. El literal para N socios está en el dictamen y lo aplica otra rama: aquí el texto queda **pendiente**. La decisión belga solo se cita como referencia comparativa y con su situación procesal exacta.
25. (2026-12-25, decisión del usuario, comunicada por la central) **Los socios restan siempre según su tramo** (no dependen de que el aviso sea engañoso) y las prácticas del aviso se suman aparte. Si el aviso y la cadena TCF dan cifras distintas, **resta la menor** y el detalle muestra las dos con su procedencia. **La nota mínima es 15** y los techos suman 85: A 25, D 15 y **45 para prácticas del aviso (B) y socios (C) juntos**. Consecuencia: a quien ya alcanza los 40 de B, los socios le suman como mucho 5.
26. (2026-12-25, decisiones del usuario y dictamen #46, comunicados por la central) **Entra en el lote 11 con la bandera encendida** en el worker de `compose.production.yaml`; el coordinador no la necesita (la petición de medición viaja en la entrada del navegador).
    - Ficha propia 0–100 con «No cuenta en la nota global todavía»; cada señal dice cuánto resta y lo no medido se lista como «No medido» sin restar.
    - **Nunca un 100 por no haber qué medir:** sin restas hace falta haber observado algo del aviso o de los socios; si no, «Sin nota», y «No aplica» cuando no hay aviso ni socios.
    - **Límites:** lectura de la carga 5 s; enlace, botones y la única carga adicional 8 s (10 s como tope duro). Un fallo o un plazo agotado deja las señales «no medida» y no cambia el resto del análisis.
    - **`TR-B5` (no hay un rechazo claro) y `TR-B6` (tras pulsar «solo lo funcional» siguen activas tecnologías de publicidad o seguimiento):** dos señales distintas dentro de los techos. `TR-B6` solo si quedan esas tecnologías y se redacta como hecho, sin juicio. El motor aún no expone el dato (lo implementa otra rama): solo «no medida», sin puntos fijados.
    - Literales definitivos en pantalla: dictamen #43 §8 (socios, siempre que haya cifra), §10 (fuente de la lista con fecha, cuando se leyó), §3 (pago; la frase sobre «Configurar» no se usa porque no se observa) y #46 (solo técnicas). Los tramos 250/500/800 son «criterio interno de transparencia». La decisión belga 21/2022 no se cita en pantalla.
    - `TR-A1`: ver «Regla única de `TR-A1`».
27. (2026-12-25, central) **Nota solo con al menos la mitad de las señales aplicables medidas** (las «no aplica» salen del total). Por debajo, «Sin nota», con lo medido y lo que falta; una resta acreditada se muestra como hecho con lo que restaría, sin cifra.
28. (misma fecha, central) Para los socios **manda la cifra que el aviso enseña a la persona**; la de la lista técnica (cadena TCF) se muestra en el detalle explicando la diferencia. Sustituye a «resta la menor» de la decisión 25.
29. (2026-12-25, central) **Se conecta lo ya observado y lo que no puede existir es «no aplica»:** con rechazo en la primera capa, `TR-B5` «no detectada» y `TR-B6` «no aplica»; primera capa leída sin casillas opcionales, `TR-B2` «no detectada» (solo primera capa); sin API del TCF, sin lista y sin mención de socios en la página, `TR-C1` y `TR-C2` «no aplica». Botones repetidos por dos gestores se comparan por nombre.

30. (2026-12-26, encargo de la central; sustituye a lo recuperado de 12c) **El informe puede listar los datos que la web declara recabar si aceptas.** Solo cuentan el aviso y su panel; la política enlazada no aporta datos. Solo nombres de datos: sin citas literales, sin nombres de empresas y sin rótulos jurídicos, preceptos ni organismo. No se compara con lo observado, no resta y no es un hallazgo. Sustituye, solo para este apartado, a las decisiones 5 (no se lee texto) y a la carga adicional única de la 26.

## Datos que la web declara recabar si aceptas

**Fuentes:** `notice` (texto visible del aviso o muro de la carga inicial) y `panel` (en una **carga aparte**, que se descarta: un solo clic en «Configurar» o, si no lo hay, en «Ver nuestros socios», y lectura de lo que aparece una vez deja de cambiar). Nunca se pulsa «Aceptar», «Guardar» ni ningún control con palabras de aceptar, guardar, enviar o pagar. Solo con un «Aceptar» reconocido en la primera capa.

**Regla de atribución:** cuenta una frase que nombra un dato, dice que se recoge o se trata y quién lo hace (la web en primera persona, o sus socios, proveedores, colaboradores o terceros). Se descarta si niega o dice que se deja de hacer, habla de rechazar, suscribirse o ejercer derechos, define en general qué es una cookie, indica cómo escribir a la web o habla de socios de un club o asociación. «Cookies de terceros», «enlaces de terceros» y similares no nombran a quien recaba. «Nuestro correo» no es un dato del visitante. La frase que anuncia con «:» alcanza a la línea siguiente y a los elementos de su lista. Ante la duda no se lista.

**Catálogo cerrado, en orden de publicación:** ubicación precisa, ubicación, navegación, dirección IP, identificadores de cookies, identificadores únicos, identificador de dispositivo, características del dispositivo, dispositivos usados, interacciones, datos de perfil, correo electrónico, teléfono, nombre y apellidos, datos de registro y datos personales sin detallar.

**Contrato:** campo opcional `declaredData` de `transparencyMeasurement`; ausente, no se pinta. `status`: `declared`, `none_recognized`, `unreadable` (`reason`: `notice_unread`, `time_limit`, `read_error`) o `not_applicable` (`no_notice`, `no_accept_option`); `sourcesRead`; `sourcesNotRead` (`source`, `reason`: `time_limit`, `read_error`, `not_offered`); `items` (`code`, `recipients`: `partners`, `providers`, `third_parties`, `collaborators`, vacío si solo lo dice de sí misma; `sources`). Con la salida del proxy sin verificar, «no reconocido» y «no aplica» pasan a `unreadable`. El parser de `core` rechaza claves desconocidas: `core` y `web` se despliegan antes que `worker` o a la vez. Esta unidad no pinta nada: la presentación es de `web` (RD-15, rediseño del informe), que solo pinta `status: declared`.

**Límites:** el panel, 8 s (10 s como tope duro). La segunda carga de la elección no repite Transparencia.

**Criterio de encendido (autorizado):** como mucho 10 s añadidos por análisis y la misma lista en 3 de 3 pasadas sobre heraldo.es y talentoypersonas.com. **Encendido el 2026-12-26** (`PUBLIC_AUDIT_V2_DECLARED_DATA_ENABLED = true`). Medido con la observación real: el panel añadió entre 1,5 y 4,5 s y cada sitio dio la misma lista en 3 de 3 (talentoypersonas.com, ninguna: «no reconocido»). En heraldo.es el panel necesita el tope de 128 túneles del proxy de salida (`nodo/TRHERALDO`); con 32 no se abre, el informe lo dice en `sourcesNotRead` y los datos salen solo del aviso, iguales en 3 de 3.

**Límites de la lectura:** solo español e inglés y el vocabulario de `worker/src/public-audit-v2-transparency-declared.ts`; una frase fuera de esas formas no se reconoce, así que la lista puede quedarse corta.

## Regla única de `TR-A1` (2026-12-25, visto bueno de la central; sustituye a las anteriores sobre esta señal)

1. Enlace a una política de privacidad, propio o externo: **no detectada** (`TR-A2` según toque; un enlace externo no se comprueba y `TR-A2` queda «no medida»).
2. Sin él, con enlaces a textos legales o de cookies: se abren los del mismo origen (máximo 2, dentro de `probeMs`). Si alguno contiene la política: **no detectada**. Si todos los enlazados se han leído completos y ninguno la contiene: **detectada**. Si alguno es externo, no abre, se lee a medias o queda fuera del máximo: «no medida».
3. Ningún enlace de ese tipo: **detectada**, haya o no mención.

Condiciones comunes para «detectada»: página completa recorrida hasta el final (incluidos enlaces ocultos en menús y carga perezosa), ningún control pulsable sin enlace que pudiera abrir la política, y dos cargas concordantes. Si falla alguna, «no medida» con causa. «Contiene la política» exige un encabezado o apartado de privacidad o protección de datos **y además** responsable y derechos; la palabra sola no basta.

La señal detectada del caso 2 lleva `legalTextsRead: true`. Peso cero. Textos provisionales (`textos-a-comprobar-por-el-abogado.md`); ninguno afirma que la política no exista.

## Salida del proxy sin verificar

Con `egressUnverified` no consta que las cargas llegaran enteras: toda conclusión por ausencia queda «no medida» (causa `egress_unverified`): `TR-A1` detectada, `TR-A2` detectada o «no aplica», `TR-B1` y `TR-B4` detectadas, `TR-B5` «no aplica», «no detectada» de `TR-B2`, `TR-C1` y `TR-C2`, y sus «no aplica». Lo visto se conserva. `TR-B3` queda entera sin medir, en cualquier estado, con `egressUnverified` y también con `pageLoad` distinto de `complete`: comparar aceptar con rechazar exige la página cargada.

## Causas de «no medida»

Cada señal sin medir se registra en el diagnóstico interno del worker (`public_transparency_unmeasured`, `transparencyCauses` con `señal:causa`, catálogo cerrado en `public-audit-v2-transparency-causes.ts`), incluidos los plazos agotados y las excepciones de la lectura, las comprobaciones y la interpretación. No se publica.

## Estado de la implementación

- Pieza 1 (contrato de señales, estados y cálculo): `core/src/public-audit-transparency-v1.ts`.
- Pieza 2 (agregador): `core/src/public-audit-transparency-aggregate-v1.ts`. Recibe la declaración por socio del sitio o su CMP y devuelve solo recuentos.
- Campo opcional `transparencyMeasurement` del informe publicado V2, fuera de rúbrica, nota global y cobertura; lo prueba `core/src/public-audit-transparency-published-v1.spec.ts`. Guarda señales y declaración; la nota se deriva al presentar.
- Pieza 6 (presentación): bloque `transparency` del informe V2 (orden 115), que solo se pinta si llega el campo. El resumen de dimensiones sigue mostrando «Transparencia» como «Previsto» mientras la bandera esté apagada. Fuente sin la segunda parte (no hay lista). Si el panel y la señal TCF difieren se muestran «Socios en el panel del aviso: N.» y «Socios en la señal TCF del sitio: M.».
- Pieza 3 (lectura de la declaración), en `worker/src/public-audit-v2-transparency-page.ts` y `-reading.ts`: socios presentados por el segmento `disclosedVendors` de la cadena TC que entrega `addEventListener`, sus categorías en la copia de la lista que el sitio haya cargado (respuesta JSON cuya ruta contiene `vendor-list` o `vendorlist`) y el número que declara el aviso, con la misma lectura que `consentNotice` (`public-audit-v2-first-layer-offer.ts`): solo un control cuyo texto es «N socios» o equivalente; una cifra dentro de un párrafo no se lee.
- Piezas 4 y 5 (señales en navegador), **parciales**:
  - `TR-A1`: ver «Regla única de `TR-A1`».
  - `TR-A2`: solo para un enlace del mismo origen; se pide el documento desde la propia página, sin credenciales y sin otra carga. 401, 403, 407, 429, 451, 503 o un fallo de red quedan «no medida».
  - `TR-B2`: solo las casillas visibles en la primera capa; no se abre el panel.
  - `TR-B3`: solo con un aceptar y un rechazar en la primera capa. Se compara a 390 y 1440 px en la carga inicial (cambiando el tamaño, sin recargar) y, solo si ahí hay diferencia, en **una única carga adicional**. «Texto frente a botón» es un rechazo sin fondo ni borde frente a un aceptar con ellos.
  - `TR-B4`: se detecta si la primera capa ofrece pagar y no ofrece rechazar (dato de `consentNotice`). Es **más amplio** que las condiciones del dictamen #7/#8 (pago y aceptación en el mismo mecanismo, sin alternativa gratuita en el recorrido): no se mira el panel. No pulsa nunca el botón de pago.
  - `TR-C1`: la cifra del aviso; sin ella, la de la cadena TC (decisión 28).
  - `TR-A3` y `TR-A4`: solo se acredita la presencia de un control del aviso que ofrece la lista; la ausencia queda «no medida».
  - `TR-B1`: solo lo visible en la primera capa. Sin botón de rechazo, con «configurar» y sin ningún texto visible que suene a rechazo, se detecta con «Aceptar: 1 clic. Rechazar no está en la primera capa.» (**texto propuesto, pendiente de aprobación**). Los clics hasta rechazar no se cuentan.
  - `TR-C2`: según la copia leída.
  - `TR-D1` y `TR-D2`: siempre «no medida» (falta definir adaptadores).
  - Los controles sin contexto de consentimiento (criterio Q13) no se clasifican: `TR-A3`, `TR-A4` y `TR-B1` quedan entonces «no medida».
- Bandera `DS_PUBLIC_AUDIT_V2_TRANSPARENCY_ENABLED` (`worker/src/public-audit-v2-transparency-config.ts`), **encendida** en `compose.production.yaml` (decisión 26). Conectada del registro de procesadores al ejecutor y al compositor; solo actúa con el navegador V2.
- De la copia de la lista no sale nada del ejecutor: se guarda en memoria durante la visita y cruza solo el contrato cerrado de recuentos; lo comprueban `public-audit-v2-transparency-reading.spec.ts`, `-flag.spec.ts` y la prueba en Chromium.
- Con la bandera encendida hay como mucho dos cargas adicionales del sitio, con la misma puerta de peticiones y cupo propio: la de comparación de botones (solo si hay aceptar y rechazar y la carga inicial muestra diferencia; nada se pulsa) y la del panel (solo si hay «Configurar» o «Ver nuestros socios»; un clic para abrirlo, decisión 30).
- Pendiente: `TR-D1`, `TR-D2`, el panel más allá de la primera capa, el texto de `TR-C1` (dictamen #43), la validación con sitios reales y la pieza 7 (calibración).

## Alcance y fuera de alcance

Dentro: señales de forma sobre la página de inicio y su mecanismo de consentimiento; lista agregada de lo declarado; nota de la dimensión y su cobertura.

Fuera:

- Leer o interpretar el texto libre de políticas de privacidad, cookies o condiciones, salvo el aviso y su panel para los datos declarados (decisión 30), que no alimentan ninguna señal.
- Comparar lo declarado con lo observado.
- Opciones de interés legítimo (spec propia).
- Aceptar, guardar preferencias, contratar o pagar.
- Comprobar que un socio haya recibido datos.
- Cuantías, sanciones, preceptos sancionadores y calificaciones de infracción.
- Información que no figure en la declaración leída. En particular, **la lista TCF no tiene categorías de sexo ni de poder adquisitivo**: el informe no las muestra ni las deduce de «perfiles».

## Origen de los datos

Cada dato publicado conserva su origen:

| Dato | Origen |
|---|---|
| Socios que presenta el sitio | Panel del CMP, leído sin guardar, y segmento `disclosedVendors` de la cadena TCF (decodificador de la pieza C de interés legítimo). Se conservan las dos cifras (dictamen #8, bloque A). |
| Categorías de datos, finalidades y funciones por socio | Copia de la GVL que carga el CMP del sitio durante la visita (decisión 20): los campos `dataDeclaration`, `purposes`, `legIntPurposes`, `specialPurposes`, `features` y `specialFeatures` de esa copia. Sin copia legible, no medido. |
| Cookies declaradas | Lista de cookies que presenta el CMP. |
| Clics, capas, casillas y forma de los controles | Observación del navegador en los flujos ya definidos. |

La lectura se hace antes de elegir y en el flujo de rechazo. Nunca se pulsa «Aceptar» ni «Guardar».

## Señales de la versión 1

Los puntos y los techos están **aprobados**. Son criterios propios del método, no obligaciones legales, y no se han calibrado con dominios reales.

| Familia (techo) | Código | Se observa | Resta |
|---|---|---|---:|
| A. Publicado y accesible (25) | `TR-A1` | No se localiza la política de privacidad, según la regla única de `TR-A1`. | 20 |
| | `TR-A2` | El enlace se localiza y el sitio responde con error o documento vacío. Excluye a A1. | 15 |
| | `TR-A3` | El aviso no ofrece la lista de terceros. | 10 |
| | `TR-A4` | El aviso no ofrece la lista de cookies. | 5 |
| B. Claridad de la elección (40) | `TR-B1` | Rechazar exige 2 clics o más que aceptar, o aceptar está en la primera capa y rechazar no, o el rechazo es socio a socio. Son las condiciones del dictamen #8. | 25 |
| | `TR-B2` | Alguna finalidad no necesaria aparece activada con consentimiento antes de actuar. No cuenta el interés legítimo. | 15 |
| | `TR-B3` | Aceptar y rechazar están en la misma capa y rechazar es un enlace de texto frente a un botón, o su área visible es menor que la mitad de la de aceptar. | 10 |
| | `TR-B4` | «Paga o acepta», con todas las condiciones del dictamen #8 (bloque B). Un «indicio» no resta. | 25 |
| C. Socios declarados (35; con B, 45 como mucho) | `TR-C1` | El sitio declara más de 250, 500 u 800 socios. Criterio interno. | 10 / 20 / 30 |
| | `TR-C2` | La declaración lista al menos un socio sin ninguna finalidad ni finalidad especial. | 5 |
| D. Información esencial (15) | `TR-D1` | No se identifica al responsable del sitio en el aviso. | 10 |
| | `TR-D2` | El aviso no indica para qué se usan los datos. | 5 |

**Número de socios (`TR-C1`, decisión 23):** el número se muestra siempre que se conozca. Hasta 250 la señal está «no detectada»; sin número, «no medida». Los tramos son criterio interno del método, no un límite legal.

Reglas de medición:

- El área y la forma de `TR-B3` se miden con las cajas renderizadas en 390 y 1440 px. Basta que ocurra en un perfil confirmado en dos cargas independientes.
- `TR-C2` y la lista agregada exigen la copia legible de la GVL (decisión 11). Sin ella quedan «no medida».
- `TR-A1` a `TR-A4` exigen una observación completa. Un fallo nuestro, un muro o un bloqueo dejan la señal «no medida».
- `TR-A2` comprueba la respuesta del enlace; no interpreta el texto.
- `TR-D1` y `TR-D2`: en la versión 1 solo se miden si el CMP expone ese dato en un campo o control identificado por un adaptador validado. No hay adaptador definido, así que quedan **«no medida»**. No se sustituyen por una lectura de texto libre. Ver preguntas abiertas.
- Sin mecanismo de consentimiento y sin cookies no necesarias observadas, las familias B y C y las señales A3 y A4 son «no aplica». Sin mecanismo y con cookies no necesarias, B, C, A3 y A4 quedan «no medida»: esa ausencia ya se trata en Cumplimiento legal.

## Fuentes sobre el número de socios

Comprobadas abriendo los documentos el 2026-12-25. Ninguna fija un máximo y **no se escribe que exista un máximo legal**.

- R. Seegers, «We and Our 837 Partners: Exploring Cookie Notices at the Vendor Level», trabajo de fin de grado, Radboud University Nijmegen, 25 de agosto de 2026 (<https://www.cs.ru.nl/bachelors-theses/>): un estudio de 100 webs de la lista Tranco, elegidas entre las que enumeran proveedores en su aviso; media de unos 250 proveedores y máximo cercano a 2.000. Cuenta lo enumerado en todos los niveles del aviso, no la cifra de la primera capa, y advierte de que un mismo proveedor puede contarse dos veces (nombre y dominio).
- Autoridad belga de protección de datos, Sala de lo contencioso, decisión de fondo 21/2022, de 2 de febrero de 2022 (IAB Europe, TCF), §435 y §472 (<https://edpb.europa.eu/system/files/2022-03/be_2022-02_decisionpublic_0.pdf>): el gran número de destinatarios y terceros dificulta un consentimiento informado; §472 se refiere a quienes reciben la petición de puja. **Situación procesal:** el Tribunal de los Mercados de Bruselas, en sentencia de 14 de mayo de 2025, anuló la decisión en parte y por motivos de procedimiento, resolvió de nuevo y mantuvo la multa; descartó la corresponsabilidad de IAB Europe sobre los tratamientos realizados por completo dentro de OpenRTB (<https://www.dataprotectionauthority.be/citizen/the-market-court-rules-in-the-iab-europe-case>). Según ICCL, parte demandante, mantuvo las infracciones de transparencia (<https://www.iccl.ie/digital-data/facts-about-the-brussels-court-of-appeal-judgement-of-14-may-2025/>). **No comprobado:** el texto de la sentencia, si trata esos dos párrafos y si hay recurso posterior. Solo referencia comparativa en esta spec; no se muestra en pantalla.

## Cálculo

1. Cada señal queda en un estado: `detected`, `not_detected`, `not_applicable` o `not_measured`.
2. Por familia: suma de las señales `detected`, limitada al techo.
3. Nota: `100 − A − mín(B + C, 45) − D`, cada familia con su techo (A 25, B 40, C 35, D 15). La nota mínima es 15.
4. Cobertura: texto aprobado «N de M comprobaciones resueltas.» (dictamen #16). M no incluye funciones aún no publicadas; `not_applicable` cuenta como resuelta.
5. Con alguna señal `not_measured`, la nota lleva «Provisional» y «Nota calculada con las comprobaciones que se pudieron evaluar.»
6. Si ninguna señal está `detected` ni `not_detected`, no hay nota: «Sin nota».
7. La dimensión no tiene topes, no concede ni retira el sello y no aparece como incumplimiento.

Mientras `TR-D1` y `TR-D2` no tengan adaptador, todo informe con aviso será provisional.

## Sin doble cómputo

- La dimensión tiene peso cero: no modifica la evaluación global, sus topes ni las notas de Privacidad y Cumplimiento legal.
- No crea hallazgos ni candidatos legales. Los candidatos de «esfuerzo de rechazo» y «paga o acepta» conservan su título y texto aprobados y se muestran **una sola vez**. Transparencia resta por el hecho medido y enlaza al mismo bloque.
- Una política o información ausente que ya sea un incumplimiento informativo acreditado mantiene allí su tope; Transparencia no añade ninguno.
- Lo que un sitio declara frente a lo que hace (cookies mal clasificadas, rastreo antes de elegir o tras rechazar) no puntúa aquí.
- Dentro de la dimensión, un mismo hecho resta una vez: `TR-B3` no se aplica si rechazar no está en la primera capa (ya es `TR-B1`); `TR-A1` excluye a `TR-A2`; con `TR-B4` detectado no se aplica `TR-B1` (dictamen #8: el muro de pago se evalúa por su regla).
- **Condición para dar peso mayor que cero:** los grupos que compartan evidencia con Privacidad o Legal cuentan una sola vez en la global (dictamen #34 E1; módulo `core/src/public-audit-shared-evidence-penalty-v1.ts` como base) y se revisa la regla «candidato: 0 puntos» del dictamen #13.

## Lista agregada de lo declarado

- Unión sin repeticiones, por identificador de categoría, de lo que declara cada socio presentado por el sitio. Los socios se deduplican por identificador TCF; sin identificador, por nombre exacto.
- Cada categoría indica cuántos socios la declaran. No se publican nombres ni identificadores de socios (decisión 13).
- Los socios marcados como eliminados en la versión usada no se muestran. Un socio presentado sin datos en la fuente cuenta en el total y figura como «sin información declarada».
- Una categoría desconocida por nuestra tabla no se traduce ni se descarta: figura como «Categoría no reconocida (número N)» y marca la lista como incompleta.
- Si la lista es parcial, se dice. Lista vacía por fallo de lectura nunca significa «no recogen datos».

### Etiquetas en lenguaje llano

El nombre oficial en inglés se muestra en el detalle junto a la etiqueta. Fuente de los nombres: TCF Policies, versión 2026-05-29.5.0.b, apéndice A.

| Categoría TCF | Nombre oficial | Etiqueta | Icono |
|---|---|---|---|
| 1 | IP addresses | Tu dirección IP | globo |
| 2 | Device characteristics | Cómo es tu dispositivo (sistema, idioma, pantalla…) | dispositivo |
| 3 | Device identifiers | Un código que identifica tu dispositivo o navegador | etiqueta |
| 4 | Probabilistic identifiers | Un identificador aproximado creado a partir de las características de tu conexión y tu dispositivo | huella |
| 5 | Authentication-derived identifiers | Un identificador creado con tus datos de acceso (correo o teléfono) | llave |
| 6 | Browsing and interaction data | Lo que ves, buscas y pulsas | cursor |
| 7 | User-provided data | Datos que tú escribes en formularios o al registrarte | formulario |
| 8 | Non-precise location data | Tu zona aproximada | mapa |
| 9 | Precise location data | Tu ubicación precisa (menos de 500 metros) | marcador |
| 10 | Users’ profiles | Perfiles sobre tus intereses o características | persona |
| 11 | Privacy choices | Tus decisiones de privacidad | escudo |

Acciones declaradas, en un grupo aparte «También declaran que pueden:»:

| Función TCF | Etiqueta |
|---|---|
| Feature 1 | Juntar estos datos con otros que vienen de fuera de este sitio |
| Feature 2 | Relacionar varios de tus dispositivos |
| Feature 3 | Reconocer tu dispositivo por la información que envía automáticamente |
| Special Feature 1 | Usar tu ubicación precisa |
| Special Feature 2 | Pedir datos técnicos a tu dispositivo para reconocerlo («huella del dispositivo») |

## Presentación

Orden en el informe: nota y cobertura, resumen, señales, detalle plegable. Junto a la nota, siempre que se muestre: «No cuenta en la nota global todavía».

### Resumen

> **Los socios que declara este sitio pueden recoger:**
> (rejilla de iconos con su etiqueta; solo las categorías declaradas)
>
> **Socios declarados en el aviso: N.**
>
> Es lo que se declara en el aviso de este sitio y en la información de sus socios. No hemos comprobado que hayan recibido tus datos.
>
> Fuente: aviso de consentimiento de este sitio (FECHA).

La fuente no cita la lista (decisión 20). Sin copia legible no se muestra la rejilla: solo el número de socios, si se conoce.

Estados sin lista:

- «Este aviso no presenta una lista de socios en lo que hemos examinado.»
- «No hemos podido leer la declaración de socios de este sitio.» Solo si tampoco hay número de socios: con la cifra a la vista se contradiría (nodo/AUTO1, 2026-12-26).
- «La lista puede estar incompleta: no tenemos información de N de M socios.»

### Señales detectadas (título y frase)

| Código | Título | Frase |
|---|---|---|
| `TR-A1` | Política de privacidad no localizada | Caso 3: No hemos encontrado en la portada un enlace a la política de privacidad. Caso 2: Los textos legales enlazados en la portada no incluyen un apartado de privacidad que hayamos podido reconocer. |
| `TR-A2` | La política de privacidad no se abrió | El enlace respondió con un error o sin contenido en la fecha indicada. |
| `TR-A3` | El aviso no muestra la lista de terceros | En el aviso examinado no hemos localizado dónde consultarla. |
| `TR-A4` | El aviso no muestra la lista de cookies | En el aviso examinado no hemos localizado dónde consultarla. |
| `TR-B1` | Rechazar cuesta más que aceptar | Aceptar: X clics. Rechazar: Y clics. |
| `TR-B2` | Hay opciones ya activadas | El panel presenta N finalidades activadas antes de elegir. |
| `TR-B3` | El botón de rechazar se ve menos | Aceptar y rechazar no se presentan con el mismo tamaño o formato. |
| `TR-B4` | Hay que aceptar el seguimiento o pagar | «Para rechazar en la primera capa se ofrece una alternativa de pago. Este informe no determina por sí solo si la elección resultante es jurídicamente válida.» (dictamen #43 §3) |
| `TR-C1` | Número elevado de socios declarados | Resta a partir de 251 socios declarados: es un criterio interno de transparencia. Aparte, siempre que haya cifra, el literal del dictamen #43 §8. |
| `TR-B5` | El aviso no ofrece un rechazo claro | «El aviso no ofrecía una opción denominada «Rechazar».» (dictamen #46) |
| `TR-B6` | Quedan publicidad o seguimiento tras elegir solo lo funcional | «Después de seleccionar «Solo cookies técnicas», se observaron tecnologías de seguimiento o publicidad que continuaron instalándose o transmitiéndose. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.» (dictamen #46; con otro botón, su texto literal) |
| `TR-C2` | Socios sin finalidad declarada | N socios figuran sin ninguna finalidad. |
| `TR-D1` | No se identifica al responsable en el aviso | En el aviso examinado no figura quién responde del sitio. |
| `TR-D2` | El aviso no explica para qué usa los datos | No hemos localizado las finalidades en el aviso examinado. |

### Detalle plegable

- Un desplegable por categoría, cerrado por defecto: etiqueta, nombre oficial, «N de M socios lo declaran» y fuente. Sin nombres de socios.
- El contenido abierto no desborda la página.

### Reglas editoriales

- Solo lo declarado, atribuido y con evidencia. Se usa «declara», «presenta», «hemos observado».
- No se imputan hechos no comprobados ni intención.
- Prohibido en todo texto publicado: «ilegal», «vende datos», «abusivo», «engañoso», «dark pattern», «cumple», cuantías y sanciones. El texto aprobado de los candidatos legales no se altera.
- No se usa ningún logotipo de IAB ni del CMP.

### Adaptación a 390 y 1440 px

- 390 px: iconos en dos columnas, sin tablas ni desplazamiento horizontal (`scrollWidth === innerWidth`).
- 1440 px: iconos en cuatro columnas o más.
- El icono nunca es la única información; lleva texto y alternativa. El color no es el único indicador.
- Los desplegables funcionan con teclado.

## GVL: términos, coste, privacidad y forma de lectura

Revisado el 2026-12-24 solo con documentación pública. **No se ha descargado la lista.** Conforme a la norma 9, no es una dependencia del proyecto hasta que el desarrollador la autorice.

Documentos:

- Términos: <https://iabeurope.eu/wp-content/uploads/2027_IABEurope_TransparencyConsentFramework_TermsConditions.docx.pdf> (la página de recursos lo fecha en diciembre de 2026; el PDF no indica fecha de efecto).
- Políticas: <https://iabeurope.eu/iab-europe-transparency-consent-framework-policies/> (versión 2026-05-29.5.0.b; revisadas en parte).
- Formatos: <https://github.com/InteractiveAdvertisingBureau/GDPR-Transparency-and-Consent-Framework/blob/master/TCFv2/IAB%20Tech%20Lab%20-%20Consent%20string%20and%20vendor%20list%20formats%20v2.md>.

| Aspecto | Lo que consta |
|---|---|
| Quién firma los términos | Proveedores y CMP participantes (§1.c). DesarrolloSeguro no es ninguna de las dos cosas. |
| Licencia | §8.a reserva a IAB Europe e IAB Tech Lab todos los derechos sobre el marco, incluida la GVL. La licencia abierta cubre las especificaciones (CC BY 3.0 en el documento de formatos), **no se ha localizado una para el contenido de la lista**. §8.b no da licencia sobre nombres ni marcas. |
| Uso permitido | §5.a.v limita el uso del marco por participantes a transparencia y bases jurídicas. Nada dice sobre un tercero que lea la lista para informar. |
| Visibilidad | §4.f: la lista se publica en un sitio visible al público. Visible no equivale a licencia de reutilización. |
| Coste | No consta cuota por consultar. Participar cuesta 1.575 € al año por proveedor, y 1.575 € o 2.075 € por CMP (§6.a). |
| Descarga | Prohibidas las peticiones desde el navegador; solo desde servidor. Se cachea según `max-age`, no más ni menos. Versión nueva semanal; hay archivos por versión. La entidad gestora dice vigilar el uso y puede bloquear. |
| Cookies, registros y telemetría de `vendor-list.consensu.org` | No se ha encontrado documentación. Descargar expone como mínimo la IP, la fecha y el agente de usuario del servidor. |

Sin confirmar:

1. Permiso para que un no participante use, guarde o republique nombres y declaraciones.
2. Derechos sobre la base de datos.
3. Cookies, retención de registros y telemetría del dominio de descarga.
4. Si la regla de caché obliga también a no participantes y cómo encaja con conservar evidencia por informe.
5. El resto de las políticas no leído (la página se revisó en parte).

**Forma de lectura decidida (decisiones 11 y 20):** la copia de la lista que el propio CMP carga durante la visita ya auditada. No se añade ninguna petición, no hay descarga propia desde el servidor ni desde el navegador de la persona usuaria, y no se pide licencia externa. El repositorio no incluye la lista, el informe no la republica y la web no carga nada de terceros.

No está confirmado que los CMP carguen la lista en un formato legible; donde no ocurra, el resultado es «no medida». No descargarla no resuelve los puntos 1 y 2: el informe publica recuentos y categorías derivados de ella, sin permiso de reutilización confirmado.

## Evidencia

Por informe: origen y fecha de cada dato, recuentos de socios, identificadores de categorías y funciones, clics y capas, medidas de los controles y estado de cada señal. Los identificadores de socio se usan para deduplicar y no se publican. No se guardan copias de la lista, cadenas TCF completas, valores de cookies ni identificadores de la persona usuaria. Retención: la del dictamen #8.

## Relación con decisiones anteriores

- **Número de proveedores.** Se mantiene la respuesta Q10 del desarrollador: dato sin comparación ni efecto en la nota (decisión 14).
- **Magnitudes internas del dictamen #4.** Los recuentos de socios enumerados, activados, con interés legítimo o contactados siguen sin publicarse.
- **Informe V2.** Al implementar, «Transparencia» deja de mostrarse como «Previsto» en [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md); ese cambio y el de la spec de puntuación van con su código.

## Criterios de aceptación

1. Con dos socios que declaran la misma categoría, el resumen la muestra una vez y el detalle dice «2 de M».
2. Ninguna categoría aparece sin al menos un socio y una fuente que la declaren. Ningún texto, atributo ni dato del informe público contiene nombres o identificadores de socios.
3. Una categoría desconocida no se traduce ni desaparece.
4. La nota es la misma con 1 socio que con 1.000; solo cambia el número informado.
5. Una familia nunca resta más que su techo.
6. Una señal `not_measured` no resta, baja la cobertura y marca «Provisional».
7. La evaluación global, sus topes y las otras dimensiones son idénticas con la dimensión activada y desactivada.
8. Rechazar fuera de la primera capa resta por `TR-B1` y no además por `TR-B3`.
9. Ningún texto contiene los términos prohibidos; una prueba de presentación lo verifica.
10. A 390 y 1440 px no hay desplazamiento horizontal y cada icono tiene texto.
11. La nota de la dimensión, cuando se muestra, lleva «No cuenta en la nota global todavía».
12. La auditoría no pulsa «Aceptar» ni «Guardar». La única petición a terceros que la visita inicial no hiciera es la que provoque el propio sitio al abrir su panel (decisión 30).
13. Ningún dato declarado aparece sin una frase del aviso o del panel que lo nombre y diga quién lo recaba, sin negarlo; de la frase no se publica nada.

## Troceo propuesto

1. Contrato de señales, estados y cálculo (módulo puro).
2. Agregador de la declaración (módulo puro, entradas sintéticas). Depende de 1.
3. Lectura del número de socios y de la copia de la lista que carga el CMP. Depende de 2 y de las piezas A y C de interés legítimo.
4. Señales de la familia B. Depende de los bloques A y B de prácticas abusivas; `TR-B2` y `TR-B3` son nuevas.
5. Señales de las familias A y C. Depende de 1 y 3.
6. Presentación y textos. Depende de 1 y 2.
7. Recogida de datos y calibración con dominios reales antes de cualquier peso mayor que cero o umbral de socios.

## Preguntas abiertas

Ninguna bloquea la versión 1. Quedan para más adelante:

1. Umbral de socios: pendiente de datos (decisión 14).
2. Publicar nombres de socios exigiría una decisión nueva (decisiones 13 y 16).

## Tarjeta en «Notas por partes» (2026-12-26, petición del usuario)

Con `transparencyMeasurement` en el informe, la fila «Transparencia» no lleva anillo ni cifra y su borde es continuo. El estado visible es «No puntúa en esta versión» (NP-1) y debajo: «Detalle en su apartado» si hay nota en su bloque (NP-7), «No se pudo comprobar lo suficiente» si no la hay (NP-8) o «No aplica». Sin medición en el informe, la fila conserva «Previsto». No cambian notas, estados ni informes publicados. Textos provisionales en `textos-a-comprobar-por-el-abogado.md`.
