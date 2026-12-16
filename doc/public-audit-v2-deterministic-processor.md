# Procesador determinista V2

El worker puede procesar los análisis de `/app/v2/` con mediciones de red deterministas. Está **apagado por defecto** (`DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=false`).

## Qué hace

1. Reclama un análisis de la cola V2 (ver [consumidor de la cola](public-audit-v2-queue-consumer.md)).
2. Lanza el perfil de transporte `transport-v1` en el contenedor aislado: DNS, TLS, redirecciones y cabeceras de seguridad.
3. Convierte los hechos mínimos en un informe V2 **incompleto**: estado `incomplete`, puntuación `not_evaluable` y la lista de medidas con su evidencia.

## Qué no hace todavía

- No emite hallazgos ni puntuación (llegan en una entrega posterior).
- No usa navegador: no hay cookies, consentimiento, rendimiento ni accesibilidad.
- No representa la redirección HTTP→HTTPS: la captura inicial es siempre `https://dominio/`.
- Si ninguna sonda devuelve datos, el análisis termina `failed` (`capture_failed`) sin informe.

## Certificado TLS inválido

Si la verificación estricta del certificado falla, la sonda hace un único handshake tolerante adicional (solo lectura, mismo presupuesto) para leer el motivo: caducado, autofirmado, nombre que no coincide u otro motivo de no verificación. Solo se activa para el perfil `transport-v1` que usa V2; `/app/` y sus perfiles `domain-v*` no cambian. Este dato todavía no se publica como hallazgo (siguientes cortes).

Cuando el motivo se conoce, el informe publica un **hallazgo técnico acreditado** de gravedad grave (`tls_certificate_expired`, `_self_signed`, `_hostname_mismatch` o `_not_verifiable`), sin precepto legal. Limita la puntuación a 50 cuando exista; el informe sigue siendo incompleto y sin puntuación mientras falten medidas. Los fallos propios del auditor nunca generan hallazgos. La vista del informe lo muestra en «Hallazgos» con el título del certificado y sin la fórmula «Incumplimiento legal acreditado», reservada a hallazgos legales.

## Cabeceras de seguridad ausentes

Si la medición de cabeceras observó el documento principal por HTTPS, cada cabecera ausente genera su propio **hallazgo técnico acreditado**, sin precepto legal: moderado para HSTS y Content-Security-Policy; leve para nosniff, protección frente a marcos y Referrer-Policy. Si el documento se redirige o la medición no está disponible, no se publica ningún hallazgo de cabeceras. Especificación: [`public-audit-v2-security-header-findings.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-security-header-findings.md).

## Error 5xx en la portada

Si la portada responde directamente con un estado 5xx y la petición HEAD independiente a la misma portada también responde 5xx, el informe publica el hallazgo técnico acreditado «La portada responde con error del servidor» (moderado, sin precepto legal). Un 5xx que el HEAD no confirma queda como dato no disponible y no genera hallazgo. Ambas peticiones son simultáneas: la confirmación descarta fallos de un método, no fallos muy breves del servidor. Especificación: [`public-audit-v2-http-server-error-finding.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-http-server-error-finding.md).

## Dominio que resuelve solo a direcciones no públicas

Si todas las respuestas DNS del dominio son direcciones no accesibles desde internet, el informe publica el hallazgo técnico acreditado «El dominio resuelve solo a direcciones no públicas» (moderado, sin precepto legal). Un dominio que no resuelve, un fallo de resolución o un conjunto con alguna dirección pública no generan hallazgo. Especificación: [`public-audit-v2-dns-non-public-finding.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-dns-non-public-finding.md).

## Privacidad y límites

Solo se guardan hechos mínimos (versión TLS, fechas del certificado, presencia de cabeceras, códigos de estado). Nunca cuerpos de respuesta ni valores de cookies. Rigen los límites del broker de salida de V1 (24 peticiones y 2 MiB por análisis, IP privadas rechazadas).

Especificación para agentes: [`agentic-guidelines/desarrollo-seguro/public-audit-v2-deterministic-processor.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-deterministic-processor.md).
