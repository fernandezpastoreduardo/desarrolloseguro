# Ideas aplazadas

Añade aquí solo cambios o features que el usuario haya decidido expresamente posponer. Al implementar una idea, elimínala de esta lista y documenta el resultado para personas en `doc/`.

## Custodia cifrada de tráfico bruto de auditorías públicas

Se aplaza hasta una fase posterior al piloto. El piloto solo procesa los bytes
originales en memoria durante el análisis y los descarta; conserva informes e
históricos con evidencia saneada durante 90 días. No se contrata almacenamiento
adicional ni se amplía o migra el VPS para esta fase.

Al retomar esta idea, volver a validar capacidad, costes y condiciones del VPS
de IONOS, y diseñar por separado el volumen dedicado cifrado, el acceso humano
mediante grupo Linux y herramienta auditada, la retención de 30 días y el
presupuesto de originales de 16 MiB por análisis. No activar los adaptadores de
almacenamiento o purga existentes antes de definir y verificar esos requisitos.

## Integración simplificada de certificación por cliente

### Objetivo

Reducir la complejidad de integrar un cliente para su certificación sin relajar
las garantías de seguridad, privacidad, trazabilidad ni el comportamiento
fail-closed. Esta planificación no modifica el contrato actual de Grumphya;
propone una evolución compatible para clientes futuros.

### Problema actual

La integración actual coordina dos repositorios y varias superficies operativas:

- JWT EdDSA, `kid`, claves públicas y atestación de releases.
- ACL de red basada en la IP observada por el proxy.
- Siete rutas de auditoría y varios scopes.
- Canal TLS de escritura y roles PostgreSQL separados.
- Validación de digest, expiración, cardinalidad y firma.
- Preflights, smoke tests y comprobaciones operativas en el VPS.

El diseño es seguro, pero demasiadas decisiones manuales hacen probable que
fallen las claves, los `kid`, las ACL, las rutas o los permisos de base de
datos.

### Solución propuesta

#### 1. Adaptador instalable

Ofrecer un adaptador versionado, distribuido como contenedor o servicio, que el
cliente instale junto a su aplicación. El adaptador tendrá healthcheck y solo
salida HTTPS hacia Desarrollo Seguro.

No tendrá acceso a PostgreSQL, al socket Docker, a secretos de la aplicación ni
a redes Docker compartidas.

#### 2. Envolvente única de evidencias

Sustituir las siete lecturas coordinadas por una única envolvente versionada:

```text
clientId
domain
environment
deploymentDigest
observedAt
validUntil
evidence[]
attestation
```

Cada evidencia contendrá únicamente datos acotados:

```text
criterionId
category
status
value
reasonCode
source
```

No se enviarán cookies crudas, HTML, capturas, usuarios, tokens, URLs
privadas ni datos de bases de datos.

#### 3. Inscripción automática

Incorporar un flujo equivalente a:

```sh
ds cert enroll --domain grumphya.com --environment production
```

El flujo generará la identidad del cliente, una credencial efímera de
instalación, la configuración del adaptador, la política de evidencias y los
datos del gateway. La clave privada permanecerá en el cliente; Desarrollo
Seguro conservará la clave pública y la revocación.

#### 4. Gateway central

El gateway de Desarrollo Seguro validará identidad, dominio, entorno, firma,
frescura, replay, digest, esquema, cardinalidad y revocación. Después
normalizará las evidencias y generará el informe.

Grumphya podrá consumir un informe certificado firmado por Desarrollo Seguro,
sin tener que exponer siete rutas ni coordinar toda la criptografía con cada
cliente.

#### 5. Activación controlada

La activación tendrá dos pasos:

1. Preflight automático.
2. Activación explícita.

Si falla una comprobación, la certificación permanece en `pending`; no se
activa la auditoría ni se emite un sello.

#### 6. Migración compatible con Grumphya

1. Mantener el contrato D actual mientras se construye el nuevo flujo.
2. Implementar gateway y adaptador.
3. Añadir un puente hacia el modelo actual.
4. Probar Grumphya con la nueva envolvente.
5. Retirar gradualmente las siete lecturas y la coordinación manual.

### Fases de implementación

1. **Contrato y decisión:** congelar el esquema `certification-adapter-v1`,
   decidir push firmado frente a pull y documentar los límites de confianza.
2. **Enrolamiento:** crear el flujo `cert enroll`, identidad por cliente,
   rotación y revocación.
3. **Adaptador:** construir el servicio aislado, sus healthchecks y su política
   de salida.
4. **Gateway:** validar y almacenar la envolvente, con códigos de diagnóstico
   seguros y correlación por `clientId`/`requestId`.
5. **Puente de Grumphya:** convertir la envolvente nueva al modelo actual sin
   activar aún la auditoría privada.
6. **Gates:** añadir preflight, pruebas de esquema, firma, expiración, replay,
   revocación, aislamiento y smoke de certificación.
7. **Piloto y documentación:** probar primero con Grumphya y publicar una guía
   de instalación, rotación, revocación y rollback.

### Impacto estimado

| Área | Integración actual | Integración propuesta |
| --- | --- | --- |
| Repositorios | Dos repositorios coordinados | Un adaptador y un contrato estable |
| Evidencias | Siete rutas y scopes | Una envolvente tipada |
| Credenciales | JWT, varios `kid`, atestación y ACL manual | Identidad por cliente gestionada centralmente |
| Red | Descubrir la IP vista por Caddy | Una salida HTTPS al gateway |
| Base de datos | Roles y canal de ingesta en el cliente | Sin acceso del adaptador a la base |
| Diagnóstico | Fallos distribuidos | Etapa, código seguro y `requestId` |
| Activación | Varias configuraciones manuales | Preflight y activación explícita |
| Revocación | Coordinación entre sistemas | Revocación central por cliente |

Como estimación inicial, el flujo actual requiere aproximadamente 10–20 pasos
operativos y entre varias horas y varios días de coordinación. Con la plataforma
preparada, un cliente nuevo debería requerir 4–6 pasos y unos 30–90 minutos de
trabajo operativo. La primera construcción del gateway, adaptador y puente
requerirá varios días; las cifras son orientativas y deberán medirse con el
piloto.

### Garantías que se mantienen

- Evidencias mínimas, agregadas y allowlisted.
- Firma, expiración, protección contra replay y revocación.
- Separación de entornos y redes aisladas.
- Estado `unknown` cuando no exista evidencia.
- Certificación bloqueada si falta cobertura crítica.
- Ningún uso de fixtures como evidencia de producción.
- Sin cookies de terceros ni datos de usuarios en el canal de certificación.

## Edición y actualización de Actualidad

La página actual es estática y sus artículos se añaden manualmente. La
ingestión automática de noticias, un panel editorial y la moderación continúan
aplazados; requieren definir fuentes, derechos de uso y responsabilidades de
revisión.

## Migrar las fuentes del sitio público bajo la aplicación web

La carpeta raíz `desarrollo-seguro/` contiene las fuentes activas del sitio
público, las páginas y recursos del sello verificable, y el generador y las
pruebas dependen de ella. Se aplaza su migración hasta que el usuario la active
con la palabra `arcarpeta`.

Al activarla, trabajar de forma aislada en esta rama: integrar primero los
cambios de `main`, y después crear un goal que abarque la migración completa.
Mover las fuentes a `apps/desarrollo-seguro/web/public-site/`, con páginas y
artículos separados de las páginas y lógica del sello; actualizar el generador,
pruebas y empaquetado conservando todas las rutas públicas actuales; verificar
build, pruebas, contenedor y Lighthouse; y retirar la carpeta raíz solo cuando
las comprobaciones pasen. Al terminar el goal, volver a integrar `main` en esta
rama y resolver y verificar cualquier conflicto o regresión. Documentar el
resultado en `doc/` y eliminar esta idea de la lista. No empezar antes de la
activación.

## Auditoría Beta D de DesarrolloSeguro

Esta tarea es independiente de la migración de fuentes del sitio público
activada con `arcarpeta`. Se aplaza hasta que el usuario la active con la palabra
`autoaudit`.

El objetivo es aplicar a DesarrolloSeguro la auditoría privada Beta D que se
usa con Grumphya, tomando como base el contrato `beta-d-0.2`, sus siete
recursos, sus 14 criterios, la evidencia firmada, las lecturas de solo lectura,
el aislamiento y las verificaciones correspondientes. DesarrolloSeguro debe
tener identidad, autorización, atestación, permisos y destino propios; no basta
con cambiar el hostname de Grumphya. Revisar y definir para cada criterio si
aplica al servicio y qué fuente lo acredita. La falta de evidencia debe quedar
como `unknown`, nunca como aprobado.

El resumen de la auditoría debe mostrarse en la ficha pública de Desarrollo
Seguro bajo las mismas condiciones que el de Grumphya: exponer solo el nombre
comprensible del criterio, su estado y una explicación general del impacto;
no publicar puntuaciones internas, valores medidos, códigos de motivo, rutas,
configuración, secretos ni detalles técnicos explotables. Si la revisión está
incompleta, caducada o no se puede verificar, mostrar «En revisión» y no
reutilizar un resumen anterior. La auditoría y su resumen permanecen separados
de la certificación pública y no activan ni modifican el sello. Ampliar la
proyección pública que hoy está limitada a `grumphya.com` solo para permitir
esta salida filtrada de DesarrolloSeguro.

Al activar `autoaudit`, trabajar de forma aislada en esta rama: integrar
primero los cambios de `main` y después crear un goal que abarque la tarea
completa. Antes de implementar, definir y documentar en `agentic-guidelines/`
el alcance, criterios, fuentes de evidencia, identidad, permisos, contrato,
vigencia, límites de red y proyección pública. Revisar cómo se separan hoy las
responsabilidades de auditoría entre `core`, `worker`, `api` y `persistence`,
y ubicar los cambios según su responsabilidad sin forzar una única carpeta
`audit/` si los adaptadores e integraciones pertenecen a paquetes distintos.

Implementar y verificar la auditoría y el resumen público con pruebas de
criterios, firma, permisos, caducidad, datos filtrados y estados incompletos;
pruebas de regresión para Grumphya; pruebas de interfaz y extremo a extremo;
build, análisis estático y pruebas de Lighthouse de laboratorio con los
umbrales del repositorio. No usar fixtures como evidencia de una auditoría
real. Mantener las lecturas auditadas en modo de solo lectura y verificar el
aislamiento y los permisos mínimos. Retirar de este archivo solo esta idea
cuando esté implementada y verificada, y documentar el comportamiento final en
`doc/`. Al terminar el goal, volver a integrar `main` en esta rama y resolver y
verificar cualquier conflicto o regresión. No empezar antes de la activación.

## Auditoría interna de capacidad de detección de ataques (`detataq`)

### Objetivo y alcance

Se aplaza hasta que el usuario la active expresamente con la palabra
`detataq`. Incorporar una categoría de auditoría interna independiente que
evalúe si una aplicación certificable es capaz de detectar, alertar e
investigar accesos no autorizados y exfiltraciones de datos, incluso cuando
las operaciones devuelven respuestas satisfactorias y los sistemas de
disponibilidad no detectan anomalías.

Diferenciar prevención, detección, alerta, capacidad de investigación y
respuesta. La ausencia de vulnerabilidades conocidas, errores o alertas no
acredita la ausencia de incidentes. No convertir Desarrollo Seguro en un SOC
ni en un receptor permanente de telemetría de clientes en esta iniciativa:
auditar la capacidad y su eficacia mediante evidencias verificables y
mínimas. Aplicar a la propia plataforma los mismos criterios que a terceros.

### Criterios candidatos de auditoría

Antes de fijar su número, identificadores, obligatoriedad y ponderaciones,
contrastar cada criterio con el catálogo Beta D vigente, reutilizar los
criterios que ya cubran la necesidad y evitar duplicidades:

| Área | Capacidad que debe acreditarse |
| --- | --- |
| Eventos de seguridad | Registro estructurado de autenticación, autorización, accesos anómalos, operaciones privilegiadas y cambios relevantes. |
| Auditoría de datos | Detección de lecturas masivas, conexiones directas, cambios de roles, exportaciones y acceso a copias de seguridad sin registrar datos consultados. |
| Tráfico saliente | Detección de conexiones y volúmenes anómalos, incluyendo extracción a través de respuestas legítimas de una API. |
| Integridad de registros | Separación de privilegios, persistencia, retención, rotación y protección o detección de alteraciones y borrados, incluso tras comprometer la aplicación. |
| Correlación | Reconstrucción temporal y atribución de eventos entre API, base de datos, proxy, contenedores, sistema operativo y red mediante identificadores técnicos no destinados al seguimiento. |
| Detección y alerta | Reglas configurables, anomalías de volumen o comportamiento, alertas accionables, gestión de falsos positivos y detección de la interrupción de la monitorización. |
| Privacidad | Exclusión de secretos, tokens, credenciales, contenidos y datos personales innecesarios; minimización, acceso restringido y retención justificada. |
| Investigación y respuesta | Capacidad demostrable de reconstruir un incidente, delimitar datos potencialmente afectados, preservar evidencias, escalar avisos y documentar límites de detección. |

Para cada control definir aplicabilidad por arquitectura, fuente de evidencia,
método de comprobación, vigencia, estado, riesgo, pruebas y limitaciones.
Distinguir presencia de configuración, funcionamiento efectivo y eficacia
demostrada; una herramienta instalada no basta para aprobar un control.
Evaluar escenarios representativos: BOLA/IDOR, cuenta o token comprometido,
lectura masiva mediante HTTP 200, extracción progresiva, acceso directo a
bases de datos y backups, dependencia o contenedor comprometido, escalada
de privilegios y manipulación o ausencia de registros.

### Garantías y límites

- Auditoría interna autorizada, remota, no intrusiva y de solo lectura,
  con mínimo privilegio, aislamiento por cliente y entorno y sin requerir
  agentes ni privilegios adicionales por defecto.
- Reutilizar, si resulta adecuado, el canal privado, la identidad propia,
  las firmas y las garantías del contrato vigente. No modificar unilateralmente
  el contrato de Grumphya.
- Evidencias tipadas, acotadas y allowlisted: resultados de comprobaciones,
  metadatos técnicos mínimos, referencia al criterio, origen y frescura.
  No transferir logs crudos, direcciones IP de usuarios, contenidos,
  resultados SQL, secretos, tokens ni datos personales de clientes.
- Verificar autenticidad, autorización, firma, vigencia, aislamiento,
  cardinalidad y protección frente a replay; rechazar evidencias inválidas.
  Ausencia de evidencia o acceso perdido equivale a estado no verificable
  (`unknown`), nunca aprobado ni prueba de que hubo un ataque. Distinguirlo
  de no aplicable, incumplimiento acreditado y control verificado.
- Soluciones propias o nativas por defecto, gratuitas sin costes de
  licencias ni nuevos servicios de pago, compatibles con privacidad y
  transparencia. Sin nuevos terceros, telemetría externa, seguimiento de
  usuarios ni modificación automática de las políticas. Evaluar también
  costes operativos y consumo de recursos. Cualquier dependencia externa
  requiere autorización según `AGENTS.md`.
- Pruebas de detección con datos sintéticos y entornos aislados; no realizar
  ataques, extracciones ni alteraciones de logs reales en producción.
  No presentar fixtures como evidencia de producción.
- Mantener resultados y evidencias en el ámbito privado de auditoría.
  No alterar puntuación, certificación, sello, directorio ni proyección
  pública hasta que se aprueben explícitamente las reglas de integración
  y la metodología versionada; no presentar una capacidad verificada como
  garantía de que no se han producido o producirán robos de datos.

### Fases de implementación (pendientes de activación)

1. **Inventario y requisitos:** revisar la arquitectura y auditoría interna
   actuales, controles Beta D, contratos, modelo de datos, documentación y
   políticas de Desarrollo Seguro. Resolver las decisiones pendientes de
   una en una; definir el alcance, escenarios, taxonomía y criterios de
   aceptación en `agentic-guidelines/`. Contrastar el catálogo con OWASP A09
   y las guías de logging, detección y respuesta de fuentes oficiales.
2. **Catálogo y evidencias:** definir criterios versionados, aplicabilidad,
   estados y esquemas de evidencia, límites de confianza y retención.
   Diseñar adaptadores agnósticos respecto a tecnologías, comenzando por
   JS/TS, PostgreSQL y contenedores si son los componentes vigentes.
   Determinar cómo comprobar capacidades reales sin recopilar datos crudos.
   Si hay dependencia de otro repositorio, presentar primero en conversación
   el prompt contractual autónomo requerido por `AGENTS.md`.
3. **Motor de auditoría:** implementar evaluadores y normalización de
   evidencias según responsabilidades existentes (core, worker, API y
   persistencia), reglas de vigencia, autorización y aislamiento, con TDD.
   No duplicar mecanismos existentes ni instalar una plataforma SIEM.
4. **Verificación de eficacia:** crear un banco de escenarios sintéticos
   reproducibles que compruebe registro, detección, alerta, latencia de
   detección, correlación, continuidad de monitorización, protección de
   logs y ausencia de información confidencial. Incorporar pruebas de
   evidencia inválida, incompleta, caducada, alterada y de aislamiento.
5. **Informe privado:** integrar una matriz por criterio y escenario con
   estado, explicación, evidencia mínima, riesgo y cobertura residual.
   Permitir identificar controles ausentes o no verificables y referencias
   oficiales sin exponer detalles sensibles ni prescribir soluciones
   personalizadas a clientes. No afirmar que se ha producido una brecha
   basándose únicamente en una carencia de detección.
6. **Piloto:** aplicar la auditoría primero a Desarrollo Seguro; reutilizar
   después Grumphya como caso de validación únicamente cuando se disponga
   de acceso, contrato y autorización pertinentes. Contrastar resultados
   con pruebas controladas, medir falsos positivos y negativos, coste
   operativo, rendimiento y regresiones en la auditoría existente.
   Separar las mejoras de detección de la propia plataforma de los
   cambios del motor certificador.
7. **Integración futura:** con los resultados del piloto, decidir por
   separado cómo incorporar esta categoría al catálogo privado vigente,
   si afecta a las ponderaciones, criterios críticos y certificación, y
   qué resumen filtrado podría publicarse. No modificar automáticamente
   certificados ni recalcular resultados históricos. Respetar las reglas
   de suspensión y revisión humana vigentes en cada fase del producto.
8. **Cierre:** validar pruebas unitarias, integración, seguridad, extremo a
   extremo, regresión, análisis estático y gates de calidad aplicables
   (incluido Lighthouse cuando proceda). Documentar metodología operativa,
   límites, uso y rollback en `doc/`. Eliminar de `wanna-bes.md` únicamente
   esta iniciativa cuando esté implementada y verificada.

### Activación

No iniciar la implementación antes de recibir `detataq`. Al activarla,
trabajar de forma aislada, integrar primero los cambios de `main`, acordar
las decisiones de alcance pendientes y definir un goal dividido en
incrementos pequeños, revisables y verificables. Aplicar SOLID, TDD y los
patrones unificados del repositorio. No modificar ni desplegar Grumphya
sin autorización independiente. Al finalizar, integrar los cambios de
`main` en la rama de trabajo y verificar conflictos y regresiones.

## Revisión del copy de la home rediseñada

Aplazada por decisión del usuario (2026-12-15). La home del rediseño «escáner
vivo» usa provisionalmente los textos de la lámina
`agentic-guidelines/desarrollo-seguro/references/home-escaner-vivo-v3.html`
(decisión D11 de `site-redesign-escaner-vivo.md`). Tras implementar T5–T7, el
usuario revisará titular, cinta de hallazgos, «Cinco lentes», pasos, públicos,
servicios y llamada final. Al hacerlo, actualizar la home, sus tests y
`doc/desarrollo-seguro.md`, y eliminar este apartado.

## Rótulo «Ética» en los textos de interpretación del motor

Aplazado en T9g del rediseño (2026-12-16). El informe de `/app/` nombra
«Legalidad» a la categoría `ethics`, pero los textos `interpretation` de
`apps/desarrollo-seguro/core/src/domain-ethics-score.ts` aún empiezan por
«Ética…». Esos textos viajan dentro de los informes guardados, así que
cambiarlos afecta a datos persistidos y a tests del worker y la API. Al
abordarlo, decidir si los informes ya publicados conservan su texto.

## Auditoría de consentimiento tras rechazar: pendiente (2026-12-18)

El rechazo del consentimiento y la publicación de la fase «tras rechazar» ya están activos en producción. Queda pendiente:

- **Respaldo con Luna** del localizador determinista de controles de rechazo. Requiere clave de OpenAI de pago, salida de red del worker hacia ese servicio y una decisión de privacidad sobre el envío de capturas. Hoy, si no hay un control de rechazo claro, el informe no publica fase «tras rechazar» (`control_not_found`).
- **Interacción de aceptación y de retirada del consentimiento**: observar qué ocurre al aceptar y al retirar el consentimiento, no solo al rechazarlo. Requiere toma de requisitos antes de definir alcance.
- **Pendientes del dictamen jurídico** (la revisión de interpretación y redacción se concluyó el 2026-12-18): catálogo por cookie y finalidad, y vía RGPD.
- **Seguimiento sin cookies (CEPD 2/2023), pendiente tras el acreditado** (el hallazgo acreditado por «almacenado» y «ambas» ya está implementado; el candidato «repetido» sigue sin acreditar). Queda: (1) ampliar la finalidad no exenta por proveedor, endpoint y parámetro con fuentes oficiales (ver «Ampliar la finalidad no exenta»); (2) decidir la acumulación de penalizaciones en la nota por varios proveedores o por cookies y por identificadores; (3) si el abogado exige una evidencia separada del mecanismo de acceso al terminal; (4) si el hallazgo acreditado tras rechazar y el candidato por URL tras rechazar para el mismo proveedor deben fusionarse en un único hallazgo. Detalle en `agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md`, sección «Pendiente tras el hallazgo acreditado».
- **Retirada o anotación de informes publicados** (2026-12-18): el procedimiento interno y el aviso público de revisión ya existen ([spec](agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md), [doc](doc/rectificacion-de-hallazgos.md)). Falta la capacidad técnica: `ds_public_audit_reports` es inmutable (trigger `ds_reject_report_mutation`), no hay función para retirar ni reemitir un informe, el informe público no muestra marca de rectificación y la aplicación no fija `opted_out_at`. Requiere una spec propia antes de implementarse.

## Carga incompleta en el informe público

Aplazado por decisión del usuario (2026-12-17). Hoy una carga incompleta de la portada (`pageLoad: "incomplete"`, ver [`public-audit-v2-browser-load-complete.md`](agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-load-complete.md)) solo aparece en el diagnóstico interno y el informe público no cambia. Al retomarlo, la carga incompleta debe cambiar la causa de captura pública y mostrarse al público, con una revisión aparte del código de causas de fallo (`PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES`), de la tabla `BROWSER_FAILURE_CAPTURE_CAUSE` y de las pruebas del informe.

## Atribuir carga incompleta a mala implementación

Aplazado por decisión del usuario (2026-12-17). Valorar si una carga incompleta de la portada puede atribuirse a una mala implementación de la web o a algo evidenciable, y en qué condiciones. Una carga incompleta puede deberse también a terceros, a la red o a la propia observación, así que no debe presentarse como incumplimiento sin evidencia demostrable (regla 19 de `AGENTS.md`). Requiere toma de requisitos antes de definir criterios y evidencias.

## Ampliar la finalidad no exenta con fuentes oficiales

Aplazado por decisión del desarrollador (2026-12-18). La tabla `identifier-purpose-rules-v2` (`apps/desarrollo-seguro/worker/src/public-audit-v2-identifier-purpose-rules-table.ts`) está vacía desde el dictamen 32 (2026-12-24), que retiró las reglas de Google Analytics `/g/collect` y `/collect` con `cid`. Todo es `undetermined` y no genera identificador de finalidad no exenta. La regla `/mp/collect` existe inactiva en la tabla de tecnología por petición, pendiente de cumplir sus condiciones. Al abordarlo, para cada proveedor: citar la documentación oficial que describa el endpoint y el parámetro identificador, revisar sus condiciones, añadir la entrada y sus tests, y actualizar la versión de reglas.

Pendientes de fuente oficial: Meta (Facebook Pixel), TikTok, Microsoft Ads (UET), HubSpot (por nombre y endpoint con lista cerrada; mientras tanto, todo HubSpot es `undetermined`), Hotjar, Adobe Analytics, Yandex Metrica, Criteo, Taboola y el resto del catálogo sin documentación revisada.

## Accesibilidad V2: comprobaciones aplazadas más allá de la primera versión

Aplazado por decisión del desarrollador (2026-12-19). La primera versión de
Accesibilidad V2 se limita a una lista cerrada de comprobaciones de alta
fiabilidad: idioma, título, texto alternativo, etiquetas de formulario,
nombres accesibles de enlaces y botones, y zoom del viewport. Quedan aplazadas
las siguientes:

- **Contraste de texto**, con sus casos límite: fondos con imagen, degradados y
  texto superpuesto.
- **Orden de encabezados.**
- **Navegación por teclado**: foco visible, orden de tabulación y trampas de
  foco.
- **Comprobación informativa de «información de accesibilidad»**: localizada,
  no localizada o no evaluable, sin puntuación. Su texto de «no localizada» y
  su alcance quedan pendientes de su propia especificación.

Cada una requerirá su propia especificación en `agentic-guidelines/` antes de
implementarse. Si alguna se publica como hallazgo, requerirá además su dictamen
jurídico previo, según la regla 19 de `AGENTS.md`.

## Retirar Lighthouse y Puppeteer de las dependencias de producción del worker

Aplazado por decisión del desarrollador (2026-12-19). Cuando la V1 (`/app/`)
sea sustituida por la V2, retirar `lighthouse` y `puppeteer-core` de las
dependencias de producción del worker. Hoy solo los usa
`apps/desarrollo-seguro/worker/src/lighthouse-mobile-profile.ts`. La V2 mide con
implementación propia, y Lighthouse real solo se usará en CI como puerta de
calidad, según [`lighthouse-laboratory.md`](agentic-guidelines/desarrollo-seguro/lighthouse-laboratory.md).
Antes de retirarlas, comprobar que ningún otro módulo las importa y que el
lockfile y los gates de CI siguen funcionando sin ellas en producción.

## Motor multi-CMP del diseño del consentimiento (tareas 3-9)

Aplazado por decisión del desarrollador (2026-12-19), porque «no es una situación normal». La spec [`public-audit-v2-consent-design-multi-cmp.md`](agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-design-multi-cmp.md) y el dictamen #5 quedan como referencia. El localizador por mecanismo (tarea 2) ya está fusionado y producción no lo usa; el motor requiere que la captura entregue geometría, visibilidad y clave de mecanismo por control.

## Alimentar la regla A con la política de cookies del sitio

Aplazado por decisión del desarrollador (2026-12-21). La evidencia de la política de cookies del sitio alimenta solo la regla de ausencia de aviso (E4). Alimentar también la regla A (`tracker_storage_without_consent`, que hoy solo cualifica cookies de proveedores curados) queda pendiente de una medición previa: cuántas cookies de seguimiento declaradas por la política no reconoce el catálogo, sobre una muestra de sitios revisada antes de decidir. Su especificación vive en [`public-audit-v2-cookie-policy-evidence.md`](agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md), sección 4, R13.

## Informe V2 integrado (MVP): aplazados

Aplazados por decisión del desarrollador en la spec [`public-audit-v2-mvp-integration.md`](agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md) (2026-12-22). Fuera del MVP; no se implementan ahora.

- **Distribución de penalizaciones y clase `privacy` / `verifiedOrganizations`.** No hay productor de estos datos. Se aplaza la distribución (`scaleBasis`) de [`public-audit-v2-scoring-dimensions.md`](agentic-guidelines/desarrollo-seguro/public-audit-v2-scoring-dimensions.md), pregunta 3.
- **Publicación de hallazgos de política de cookies.** Requiere conservar el fragmento, su URL y una retención definida (MVP, Q2).
- **Disparador del tope 50 informativo en el MVP.** El tope `informative_breach_accredited` queda implementado y probado en el módulo de nota, pero no hay fuente de hallazgo que lo active en el MVP. Falta definir y verificar su disparador (MVP, Q8).
- **Vía de administración de conservaciones y retiradas de evidencias (LV5).** Ruta o herramienta para colocar y levantar una conservación excepcional y para marcar una evidencia publicada como retirada. Hoy solo existen funciones internas auditadas (`ds_place_public_audit_evidence_hold_v1`, `ds_lift_public_audit_evidence_hold_v1`, `ds_withdraw_public_audit_evidence_v1`), sin ruta ni pantalla. Decidido por el desarrollador (2026-12-23): se aplaza. Spec en `public-audit-evidence-retention-v1.md`.
- **Sellos.** Concesión, publicación y gestión de sellos (MVP, Q7; dictámenes #13 y #14).
- **Luna.** Captura por regiones y evaluación de interés legítimo o EIPD.
- **Verificación `ttp`.** La política oficial de TikTok la identifica como cookie de primera parte con 1 año ([política general de cookies de TikTok](https://www.tiktok.com/legal/page/global/cookie-policy/en)). Falta la decisión del abogado para activarla (sección 9.4, pregunta 1).
- **Reparto de agentes en `AGENTS.md`.** La decisión Q9 de la spec (planificador Opus y ejecutores Sonnet para la presentación) no coincide con la norma de reparto de `AGENTS.md` (subagentes Haiku). Hay que alinear el texto antes de usarla.

## Registro pasivo de la política con declaraciones técnicas o necesarias

Aplazado por decisión del agente principal (2026-12-22, opción B, revisable). La lectura pasiva de la política de cookies (CP3) solo conserva las cinco categorías de R1. Una cookie no reconocida que la política declara técnica o necesaria se clasifica `undeclared`, no `declared_technical` (Q6 de [`public-audit-v2-mvp-integration.md`](agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md), sección 9). Opción A: ampliar el registro para conservar también esas declaraciones, con su cambio de spec y pruebas, y distinguir `declared_technical`.

## Error interno del análisis V2 mostrado como etiqueta

Aplazado por decisión del desarrollador (2026-12-23). Hoy, cuando un trabajo V2 falla (por ejemplo con `lease_expired` o con un fallo interno de la etapa de consentimiento), la interfaz tarda muchos minutos y muestra solo una etiqueta roja «No se pudo terminar» con «Empezó a las HH:MM · terminó a las HH:MM». Eso no es una forma aceptable de notificar un error interno. Decisión del desarrollador (2026-12-23): los fallos internos se arreglan; no se desactivan banderas para ocultarlos.

Alcance pendiente de diseñar:

- **Vista de error clara en lenguaje llano:** qué ha pasado, que no es culpa del usuario y qué puede hacer (reintentar, volver o avisar).
- **Progreso conservado:** mostrar las fases completadas hasta el punto del fallo y marcar la fase fallida.
- **Fallo temprano:** el worker debe fallar pronto con un código de etapa, no esperar minutos hasta mostrarlo.
- **Sin códigos internos:** no mostrar al usuario códigos como `lease_expired`.

Decisión provisional (2026-12-24): con el worker vivo, 5 minutos sin avanzar es fallo y el reintento es manual (un worker caído o un despliegue se reintentan solos); hecho en `agentic-guidelines/desarrollo-seguro/public-audit-v2-stalled-job.md`. Texto ERR-1 resuelto (dictamen n.º 33). Pendiente: el sondeo de estado.

## Rama «aceptar y retirar» en la canalización V2 (CUB2, 2026-12-25)

Aplazado por decisión del desarrollador (modal, 2026-12-25): la rama de aceptar y retirar no se ejecuta en la canalización
V2. Hoy sus fases «aceptada» y «tras retirar» quedan sin alcanzar. Alcance pendiente, fuera del básico. En diagnósticos e
informe debe salir como «no ejecutada en esta versión», con estado propio: ni fallo de etapa, ni incompleta, ni hueco de
cobertura. No afecta a que el informe sea completo ni a la nota. Textos provisionales en
`agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md`.

## Ampliación del catalán (2026-12-25)

Aplazado por decisión del desarrollador. Ya está hecho el vocabulario para leer los botones del aviso en catalán/valenciano, gallego y euskera. Pendiente para más adelante, en catalán: los textos informativos del aviso que aún no se reconozcan; y, si se decide, el propio informe en catalán.

## Avisos caseros con Luna (2026-12-25)

Aplazado por decisión del desarrollador. La detección de avisos caseros con señales fijas se queda. Luna, en el futuro, se usará solo como respaldo para lo que esas señales no resuelven: avisos dentro de marcos o en árbol cerrado, avisos no superpuestos y casos dudosos. Luna sigue apagada.

## Transparencia: datos que un muro de pago declara compartir (2026-12-25)

Transparencia: en muros de pago tipo heraldo.es, listar los datos que el propio sitio declara que se comparten si se pulsa Aceptar. Fase posterior: contrastarlo con lo observable tras aceptar y señalar datos transmitidos que no se declaran (requiere que el analizador pulse Aceptar, hoy retirado de la V2). Requisitos sin tomar.
