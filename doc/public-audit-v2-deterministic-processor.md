# Procesador determinista V2

El worker puede procesar los análisis de `/app/v2/` con mediciones de red deterministas, sin navegador. Es el procesador que se registra en el worker de producción. Está **activado en producción desde el 2026-12-17** (`DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true` por defecto en Compose de producción). Si la bandera se apaga, los análisis solicitados esperan en cola. Para apagarla, fija `false` y redespliega (ver [rollback de los flags V2](ci-cd.md#rollback-de-los-flags-v2)).

## Qué hace

1. Reclama un análisis de la cola V2 (ver [consumidor de la cola](public-audit-v2-queue-consumer.md)).
2. Lanza el perfil de transporte `transport-v1` en el contenedor aislado: DNS y respuesta HTTPS de la portada, certificado y TLS, redirecciones posteriores a la petición HTTPS, y cabeceras de seguridad.
3. Convierte las mediciones en un informe V2 **incompleto**: estado `incomplete`, sin puntuación numérica (la puntuación es `not_evaluable`) y la lista de medidas con su evidencia.
4. Publica **hallazgos técnicos acreditados** cuando la medición lo prueba: certificado, cabeceras de seguridad, error de servidor en la portada y dominio que resuelve solo a direcciones no públicas. Cada uno se describe más abajo.

## Qué no hace todavía

- No usa navegador: no hay cookies, almacenamiento, consentimiento, rendimiento ni accesibilidad. El procesador con navegador existe y está registrado en producción desde el 2026-12-17.
- No publica puntuación numérica. En esta fase el informe nunca llega a una cifra, porque falta la observación de consentimiento.
- No mide la redirección HTTP→HTTPS: la captura inicial es siempre `https://dominio/`.
- No mide rutas concretas distintas de la portada. Por eso no hay hallazgo de página no disponible (404) en los informes de producción.
- Si ninguna sonda devuelve datos, el análisis termina `failed` (`capture_failed`) sin informe.

## Certificado TLS inválido

Si la verificación estricta del certificado falla, la sonda hace un único handshake tolerante adicional (solo lectura, mismo presupuesto) para leer el motivo: caducado, autofirmado, nombre que no coincide u otro motivo de no verificación. Solo se activa para el perfil `transport-v1` que usa V2; `/app/` y sus perfiles `domain-v*` no cambian.

El coordinador completa siempre el resultado con hechos de privacidad y de primera entrada; la validación que aplica antes de responder al worker acepta esos campos también para `transport-v1` (corregido el 2026-12-17: sin ello el primer análisis V2 en producción fallaba con `capture_failed`, tras `executor_response_invalid` en el coordinador).

Cuando el motivo se conoce, el informe publica un **hallazgo técnico acreditado** de gravedad grave (`tls_certificate_expired`, `_self_signed`, `_hostname_mismatch` o `_not_verifiable`), sin precepto legal. Limita la puntuación a 50 cuando exista; el informe sigue siendo incompleto y sin puntuación mientras falten medidas. Si el handshake tolerante no llega a completarse, no hay hallazgo: la medida queda como no disponible, con una causa cerrada (`tls_validation_failed`). Los fallos propios del auditor nunca generan hallazgos. La vista del informe lo muestra en «Hallazgos» con el título del certificado y sin la fórmula «Incumplimiento legal acreditado», reservada a hallazgos legales.

## Protocolos TLS obsoletos aceptados

Para el perfil `transport-v1`, la sonda de versiones TLS intenta un handshake HTTPS con TLS 1.0 y con TLS 1.1 (además de 1.2 y 1.3), con el mismo presupuesto de peticiones y tiempo que el resto de la medición. Solo si el servidor completa el handshake con TLS 1.0 o 1.1, el informe publica un **hallazgo técnico acreditado** de gravedad moderada (`tls_obsolete_protocols_accepted`), sin precepto legal y sin límite de puntuación. El detalle técnico lista las versiones aceptadas en las filas TLS de la medición. Si una versión no se pudo comprobar (timeout, presupuesto agotado o fallo del auditor), no cuenta como aceptada y no genera hallazgo.

Limitación: si el servidor solo acepta TLS 1.0 o 1.1 y no completa el handshake inicial, la medición del certificado queda no disponible y tampoco hay hallazgo. Especificación: [`public-audit-v2-transport-findings.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-transport-findings.md).

## Cabeceras de seguridad ausentes

Si la medición de cabeceras observó el documento principal por HTTPS, cada cabecera ausente genera su propio **hallazgo técnico acreditado**, sin precepto legal: moderado para HSTS y Content-Security-Policy; leve para nosniff, protección frente a marcos y Referrer-Policy. Si el documento se redirige o la medición no está disponible, no se publica ningún hallazgo de cabeceras. Especificación: [`public-audit-v2-security-header-findings.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-security-header-findings.md).

## Error 5xx en la portada

Si la portada responde directamente con un estado 5xx y la petición HEAD independiente a la misma portada también responde 5xx, el informe publica el hallazgo técnico acreditado «La portada responde con error del servidor» (moderado, sin precepto legal). Un 5xx que el HEAD no confirma queda como dato no disponible y no genera hallazgo. Ambas peticiones son simultáneas: la confirmación descarta fallos de un método, no fallos muy breves del servidor. Especificación: [`public-audit-v2-http-server-error-finding.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-http-server-error-finding.md).

## Dominio que resuelve solo a direcciones no públicas

Si todas las respuestas DNS del dominio son direcciones no accesibles desde internet, el informe publica el hallazgo técnico acreditado «El dominio resuelve solo a direcciones no públicas» (moderado, sin precepto legal). Un dominio que no resuelve, un fallo de resolución o un conjunto con alguna dirección pública no generan hallazgo. Especificación: [`public-audit-v2-dns-non-public-finding.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-dns-non-public-finding.md).

## Privacidad y límites

Solo se guardan hechos mínimos (versión TLS, fechas del certificado, presencia de cabeceras, códigos de estado). Nunca cuerpos de respuesta ni valores de cookies. Rigen los límites del broker de salida de V1 (24 peticiones y 2 MiB por análisis, IP privadas rechazadas).

Especificación para agentes: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-deterministic-processor.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-deterministic-processor.md).

## Cookies y almacenamiento de rastreadores antes de elegir

> **Estado: activado en producción desde el 2026-12-17.** El procesador de navegador (`createPublicAuditV2BrowserProcessor`) está registrado detrás de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`, que vale `true` por defecto en Compose de producción. Los informes de análisis con navegador incluyen hechos de navegador; la sección «No usa navegador» de arriba describe solo el procesador determinista de red.

Cuando se active, el auditor abre la portada en un navegador efímero y **solo observa**: no acepta, no rechaza, no hace clic y no escribe en el perfil. Registra lo que existe antes de cualquier elección.

### Qué se publica

- **Cookies**: nombre, dominio, atributos (`Secure`, `HttpOnly`, `SameSite`, sesión), si es de primera parte y, si se reconoce, el proveedor del catálogo.
- **Almacenamiento local, de sesión e IndexedDB**: tipo y nombre de la clave, con su reconocimiento.
- **Peticiones a terceros**: hostname, tipo de recurso, código de estado y si la URL contenía un parámetro con nombre de identificador. Nunca se publican valores, URLs completas ni cuerpos.

El informe no publica valores de cookies ni de almacenamiento. Una lista vacía significa «no observado», nunca «no existe».

### Qué es un incumplimiento legal acreditado

Un informe lo presenta como **incumplimiento legal acreditado** cuando una cookie o una clave de almacenamiento de un proveedor curado con finalidad analítica, publicitaria, de mapas de calor o social aparece antes de cualquier elección. Se publica **un hallazgo por proveedor**, citando las observaciones de todas las ramas donde aparece.

Base (según [`agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-findings.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-findings.md)):

- Precepto: artículo 22.2 de la Ley 34/2002 (LSSI), fuente `es-lssi`.
- Calificación legal: infracción leve, artículo 38.4.g, por el texto vigente.
- Sanción: máximo legal de 30.000 € según el artículo 39. No hay mínimo legal en este precepto; el informe muestra el máximo como cifra de referencia, nunca como multa impuesta.
- Autoridad competente: Agencia Española de Protección de Datos (artículo 43.1). La actuación puede ser de oficio o por denuncia.

El hallazgo tiene severidad interna `grave` (criterio de la nota, no calificación legal) y limita la puntuación a 50. El resumen del informe pasa a «Incumplimiento legal acreditado» (`confirmed_legal_violation`). El informe sigue siendo incompleto y sin puntuación mientras falten medidas.

### Qué no es un incumplimiento legal acreditado

- Cookies y almacenamiento de proveedores de la semilla sin clasificar: se publican como hechos, sin hallazgo.
- Cookies no reconocidas (técnicas o exentas): se publican como hechos, sin hallazgo.
- Peticiones a terceros sin cookie: se publican como hechos medidos, sin hallazgo. La conducta correspondiente sigue pendiente de decisión.

### Si la observación de navegador no llega al informe

El informe sale igualmente, con la parte de red. La línea de tiempo de la etapa de captura muestra la causa cerrada: `capture_timeout` (la portada no cargó a tiempo), `capture_protocol_failed` (el navegador no pudo lanzarse o navegar), `capture_budget_exceeded` (superó el presupuesto de peticiones, cookies o claves) o `capture_observation_incomplete` (observación interrumpida o sin punto de partida de red). El código interno del fallo no se publica.

## Qué dice el informe cuando una etapa queda incompleta

La cronología y «Observaciones no completadas» explican la causa con un texto propio (no «Causa técnica registrada.»):
`capture_observation_incomplete` («la observación de esta etapa no se completó»), `capture_timeout` (la página no cargó a
tiempo), `capture_protocol_failed` (el navegador no pudo abrir o recorrer la página), `capture_budget_exceeded` (se superaron
los límites de peticiones o tamaño) y `assessment_incomplete`. Un código desconocido conserva el texto genérico. Hoy, un
informe V2 sale incompleto por diseño porque los pasos posteriores a la elección de consentimiento aún no se ejecutan.
