# Custodia y procedencia de fuentes para la auditoría pública v1

## Alcance

Definir la custodia de evidencia y la procedencia de fuentes para los análisis públicos `public-audit-v1`, antes de conectar la interpretación Luna. Este contrato prepara referencias reproducibles entre una observación, sus fuentes y las atribuciones que el informe puede mostrar. No modifica la auditoría privada, la certificación, el sello, los escaneos programados ni sus contratos.

La captura de tráfico original es efímera. Se procesa en memoria dentro del límite aprobado de 16 MiB por análisis y se descarta al terminar, fallar, expirar o cancelarse. No se persisten cuerpos de red, HAR, payloads, frames, cookies, valores de storage, formularios, cabeceras con secretos, perfiles ni cachés del navegador. `public-audit-ephemeral-evidence-v1.md` sigue siendo el límite de captura; las reglas previas para persistir originales y su volumen dedicado quedan aplazadas.

## Clases de fuente y evidencia

Cada referencia pertenece a una de estas clases, sin convertir una en otra por inferencia:

| Clase | Qué acredita | Procedencia mínima |
| --- | --- | --- |
| `legal_authority` | Texto normativo, resolución o guía de autoridad consultada. | Referencia y versión exactas del registro aprobado, emisor, título, URL pública, jurisdicción declarada por el catálogo, idioma, revisión, hora de consulta, estado de recuperación y SHA-256 de la cadena HTML entregada al lector, codificada como UTF-8, cuando haya recuperación correcta. No representa necesariamente los bytes originales de transporte. |
| `business_claim` | Una afirmación publicada por la entidad auditada o por un proveedor/empresa. | Entidad a la que se atribuye la afirmación, clase del documento, URL HTTPS oficial registrada, título, referencia/versión, estado y hora de consulta; hash de la cadena HTML entregada al lector, codificada como UTF-8, cuando se recupere. La afirmación no es un hecho medido por el auditor. |
| `auditor_observation` | Un hecho reproducible del navegador, DNS, TLS, HTTP o tráfico observado durante este análisis. | `runId`, control, fase, hora, resultado, certeza, referencia a proyección saneada y, cuando corresponda, referencia separada a la fuente legal usada para evaluar ese hecho. |

El registro versionado actual de fuentes es la autoridad para las referencias legales y regulatorias. Las clases de evidencia de esta especificación son una categoría del informe, ortogonal al `kind` inmutable de cada entrada del registro: no se renombra ni duplica el catálogo, ni cambian `sourceRef` o versiones históricas. `legal_authority` puede referenciar entradas `legal_primary`, `regulator_guidance` o `technical_standard`; `business_claim`, entradas `official_vendor_documentation` o `audited_entity_document`. `auditor_observation` es una medición de la ejecución y no se convierte en una entrada de fuente; puede citar por separado la fuente registrada usada para interpretarla. El kind existente `auditor_measurement` conserva su significado en el catálogo y no se asigna a cada observación de ejecución.

Las fuentes existentes no se consideran correctas, vigentes, aplicables ni republicables por el mero hecho de estar catalogadas; la revisión y licencia siguen siendo metadatos visibles. En particular, `not-stated-by-publisher` no concede licencia para copiar o publicar el texto. Una fuente no registrada no se consulta en este incremento.

## Atribución de host, servicio, empresa y jurisdicción

La atribución se expresa como cuatro afirmaciones independientes. Cada una incluye su estado (`confirmed` o `unknown`) y referencias de evidencia propias:

- **Host:** hostname observado en navegación, redirección o solicitud; puede incluir la referencia saneada al endpoint observado. DNS/IP no determina por sí solo quién opera el host.
- **Servicio:** servicio identificado por una entrada revisada del catálogo o documentación oficial inequívoca. Un hostname parecido a una marca no basta.
- **Empresa:** entidad empresarial atribuida mediante documento oficial registrado y coincidencia inequívoca, o una fuente oficial que la nombre expresamente. Un destino sin atribución conserva su hostname y se etiqueta como no atribuido.
- **Jurisdicción:** jurisdicción declarada por una fuente legal, regulatoria o empresarial pertinente. No se infiere de la IP, proveedor de red, hostname, idioma del sitio ni ubicación aparente del servidor.

La evidencia de un nivel no rellena automáticamente los demás. Las afirmaciones del sitio auditado y las del proveedor se etiquetan como declaraciones; las observaciones del auditor se etiquetan como mediciones. La evidencia legal se vincula a la conducta y al precepto evaluados, sin transformar una referencia legal general en prueba de que ocurrió la conducta.

## Recuperación y egress

- Una solicitud de recuperación contiene solo `sourceRef`, versión exacta y señal de cancelación. No acepta URL, hostname, ruta ni texto proporcionado por la petición o por un modelo. El flujo existente permite como máximo una recuperación de fuente y una reevaluación por análisis; la respuesta final de Luna no dispara herramientas adicionales.
- El destino se resuelve desde el registro versionado enlazado al análisis. Solo HTTPS, DNS fijado a direcciones públicas, puerto estándar y el límite existente por documento: 10 s, 1 MiB recibido, 64 KiB de texto extraído saneado y hasta 3 redirecciones del mismo host; sin cookies, credenciales ni autenticación. Como el análisis solo puede recuperar una fuente, no se inventa una cuota agregada ni se reutiliza el presupuesto de 16 MiB de la captura. Si una fase posterior permite más recuperaciones, su especificación deberá definir una cuota agregada antes de implementarlas. Se rechazan redirecciones a otro host.
- El tipo de contenido no admitido, incluida una fuente PDF sin extractor aprobado, queda como `unavailable` con código seguro. No se busca una copia alternativa ni se cambia a una URL no registrada.
- El contenido recuperado se considera no confiable y solo vive en memoria durante el análisis. Esta fase no invoca ni transmite texto fuente a Luna; su consumo por Luna corresponde a la fase posterior y requiere cumplir su contrato contra prompt injection.
- No se añade egress general ni una nueva dependencia. Las herramientas de recuperación siguen sometidas a los límites SSRF/egress existentes y a los controles de cancelación y diagnóstico seguro.

## Persistencia y retención

- El informe público puede conservar únicamente la proyección saneada, las referencias/versiones de fuentes, sus hashes/estados/fechas y las atribuciones respaldadas. No conserva cuerpo legal, texto fuente, HTML, URL con query o fragmento, bytes originales, secretos ni valores identificables de solicitudes o respuestas.
- Las referencias públicas deben resolver a la versión exacta del registro utilizada por el análisis. Si no se puede resolver, el informe indica fuente no disponible o referencia inválida; no sustituye silenciosamente la fuente por la versión actual.
- Los nuevos informes `public-audit-v1` reutilizan la política de historial público aprobada: máximo 12 resultados por dominio; purga de informes `on_demand` tras 30 días sin actividad cuando no haya una certificación activa; y purga general al superar 90 días desde el cierre. Los informes históricos existentes se conservan según su contrato original. Esta retención afecta informes saneados del perfil nuevo, no autoriza guardar tráfico bruto ni reutilizar su política de almacenamiento. No altera la retención de datos privados ni las reglas de certificación.
- La persistencia del informe se integra mediante el perfil y API dedicados `public-audit-v1`; no se reutiliza el contrato legacy de certificación para esta nota ética.

## Fuera de alcance

- Persistir originales, habilitar volumen cifrado, ACL/grupo Linux, herramienta de lectura de originales o retención de originales.
- Invocar Luna, enviarle texto fuente o evidencia original, permitirle elegir destinos de red o habilitar búsqueda libre.
- Atribuir automáticamente empresa, servicio o jurisdicción a partir de DNS, IP, patrones de hostname o reputación externa.
- Añadir proveedores de datos, fuentes externas, datasets o dependencias sin autorización expresa y revisión previa de privacidad, seguridad, licencia, aviso legal, coste, cookies, telemetría y transmisión a terceros.
- Cambiar reglas de certificación, sello, agenda de escaneos o retención privada.

## Criterios de aceptación

1. Los contratos distinguen `legal_authority`, `business_claim` y `auditor_observation`; no aceptan evidencia sin categoría ni conversión implícita de declaración en medición.
2. Cada referencia de fuente utilizada resuelve por `sourceRef` y versión exacta en el snapshot enlazado al análisis. Las versiones huérfanas, duplicadas o sustituidas se rechazan o se declaran no disponibles con causa concreta.
3. Las atribuciones host/servicio/empresa/jurisdicción son independientes, llevan sus propias referencias y admiten `unknown`. Una prueba confirma que una IP o hostname por sí solos no producen atribución empresarial ni jurisdiccional.
4. El flujo permite como máximo una recuperación de fuente y una reevaluación por análisis. La recuperación no permite destinos definidos por el solicitante, modelo o contenido recuperado; verifica HTTPS/DNS/egress, ausencia de credenciales y cookies, cancelación, los límites por documento de 10 s/1 MiB/64 KiB y rechazo de redirección cross-host. Los errores no exponen cuerpo, stack, secretos ni URL sensible.
5. El hash y la referencia de fuente identifican la cadena HTML entregada al lector, codificada como UTF-8, sin persistirla; el hash no identifica necesariamente los bytes originales de transporte. Texto recuperado, HTML y tráfico original no aparecen en logs, mensajes entre procesos, petición a Luna, base de datos, API ni informe. Esta fase no llama a Luna.
6. La serialización del informe permite refs, hashes y estados seguros, pero rechaza campos de bytes/texto bruto, cookies/headers sensibles, query, fragmentos, credenciales y propiedades desconocidas.
7. El recorrido de persistencia/API aplica máximo 12 informes por dominio, la purga pública `on_demand` a 30 días sin certificación activa y el máximo general vigente de 90 días; conserva informes históricos en su versión original y no cambia retención, rutas, autenticación, datos o pruebas de auditoría privada, sello, certificación y scheduler.
8. No se agregan dependencias ni se conecta el filesystem store de evidencia original. Las suites de contrato, lector/fetcher, integración de persistencia e informe, regresiones de proveedores y auditoría privada pasan antes de CI; las puertas estáticas y de laboratorio de `AGENTS.md` también deben pasar antes de push.

## Pruebas que debe cubrir la implementación

- Pruebas de contrato para las tres clases, procedencia/versiones, estados de consulta, jurisdicción y referencias por nivel de atribución.
- Pruebas negativas para host/servicio/empresa/jurisdicción ambiguos, referencias no registradas, versiones cambiadas, URLs inseguras, campos inesperados y evidencia sensible.
- Integración de lector HTTPS con DNS/egress controlados: same-host redirect, cross-host redirect, respuesta no HTML, timeout, cancelación, exceso de bytes, DNS/TLS fallido y ausencia de cookies/credenciales.
- Pruebas con marcador sintético que verifiquen su ausencia en logs, colas, petición a Luna, persistencia, API e informe en éxito, fallo, timeout y cancelación.
- Prueba PostgreSQL/API de round-trip para referencias y hashes saneados, versión exacta de catálogo, límite de 12 informes y ambas purgas (30 y 90 días); fixtures históricos y suites privadas para confirmar que no cambian.
- Recorrido integrado que presenta fuente/atribución/limitación de forma coherente y nunca publica una cifra si falta una observación esencial.
