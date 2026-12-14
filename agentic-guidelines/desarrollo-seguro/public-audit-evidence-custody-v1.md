# Custodia de originales de auditoría pública v1

> **Estado del piloto:** esta especificación de persistencia de originales está
> aplazada y no autoriza almacenamiento en el piloto. La regla vigente es
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance de T08-B

Fijar los límites de almacenamiento, cifrado, acceso y borrado antes de
conectar captura o lectores con originales. Este incremento define el
comportamiento exigido; no añade el volumen de producción ni cambia todavía
Compose, el worker, la API, Luna, la retención de informes o el historial.

## Datos que pueden conservarse

- Solo se conserva un original selectivo cuando respalda un hallazgo o una
  comprobación determinista revisable. No se conservan cuerpos irrelevantes,
  ficheros subidos, credenciales ni formularios con datos reales.
- El catálogo cerrado de `artifactKind` v1 es: `http_request_body`,
  `http_response_body`, `websocket_frame` y `send_beacon_body`. Un productor
  debe asociar el artefacto con una evidencia del mismo run y fase; no puede
  inventar tipos ni enviar cabeceras o rutas como parte del identificador.
- Las pruebas de formularios usan datos sintéticos. No se ejecutan altas, pagos,
  envíos reales ni acciones destructivas.
- `http_request_body` solo admite valores generados sintéticamente por el
  auditor y observados sin enviar el formulario. Los otros tres tipos solo se
  retienen si un clasificador local versionado admite el formato, acredita la
  relevancia probatoria y no detecta patrones de credenciales o datos
  personales. Es una regla conservadora basada en allowlists y fixtures, no una
  garantía matemática de ausencia; contenido desconocido o dudoso se rechaza.
  En ese caso quedan longitud, huella y metadata permitida. Un error o rechazo
  del clasificador nunca se convierte en permiso por defecto.
- En T08-C, la allowlist v1 de bytes de texto será UTF-8 y se limitará a
  `text/html`, `text/css`, `text/plain`, `application/json`,
  `application/javascript`, `text/javascript` y
  `application/x-www-form-urlencoded`; los cuerpos binarios,
  multipart, comprimidos no decodificables y formatos no reconocidos se
  rechazan. WebSocket acepta solo frames de texto UTF-8. Beacon y request
  aceptan únicamente formatos de texto de la lista y marcadores sintéticos del
  auditor. Los bytes son el payload de aplicación expuesto por el colector,
  antes de saneamiento, no un volcado de conexión con cabeceras.
- Los valores de cookies, `localStorage`, `sessionStorage`, IndexedDB,
  formularios no sintéticos, `Authorization`, `Cookie`, `Set-Cookie`, URLs con
  query/fragment y parámetros con posibles tokens no forman parte del catálogo
  de bytes. Se conservan solo las proyecciones saneadas y metadata/huella
  permitidas. Las cabeceras necesarias se normalizan mediante una lista
  explícita en la capa de captura; no se copia un bloque HTTP crudo a custodia.
- Si no se puede descartar que el artefacto contenga credenciales o datos
  personales, se descarta su contenido y se conserva únicamente la metadata y
  la huella permitidas por el manifiesto T08-A.
- Solo se admite el catálogo cerrado anterior, versionado por el colector. Cada
  original tiene como máximo **1 MiB**. Un artefacto mayor no se trunca ni se
  guarda parcialmente: se registra su metadata/huella y una limitación de
  evidencia.
- La suma de originales de un run no puede superar **16 MiB**, incluyendo los
  artefactos de todas sus fases de consentimiento. La reserva de cuota es
  atómica frente a escrituras concurrentes. Al agotarse, no se guarda el
  siguiente original y el run conserva un diagnóstico explícito de cobertura
  reducida; no se elimina ni se sobrescribe evidencia ya aceptada.
- El SHA-256, longitud, fase, fechas, formato y versión del colector se validan
  contra el manifiesto T08-A. No se aceptan rutas, nombres de fichero,
  URLs ni bytes desde identificadores aportados por el sitio auditado.

## Backend y fronteras de acceso

- Los originales residen en un volumen dedicado del host de producción,
  cifrado en reposo y montado explícitamente para custodia. No se guardan en la
  base de informes ni en el volumen efímero del worker.
- El despliegue falla cerrado si el punto dedicado no está montado, no acredita
  el estado cifrado exigido por operaciones, tiene permisos incorrectos o no
  permite verificar espacio/cuota. No se crea silenciosamente un directorio
  alternativo en el disco raíz.
- Un componente de custodia limitado es el único propietario de lectura y
  escritura del volumen. El worker entrega originales mediante un canal local
  acotado y no recibe una ruta del host. API pública, frontend, informe,
  procesos de certificación y Luna no montan el volumen ni pueden leer sus
  bytes.
- El canal del worker acepta solo operaciones de alta vinculadas a un run
  admitido y a referencias opacas del manifiesto. No tiene operación de
  lectura, listado, borrado ni elección de ruta.
- `authorized_staff` se mapea al grupo Linux dedicado
  `ds-audit-evidence-readers`, cuya membresía gestiona Operaciones. Los
  originales solo se leen con la herramienta host de custodia, que verifica
  identidad de grupo y registra actor, hora, run, referencia y resultado de
  lectura. No se habilita descarga por API pública ni permiso para Luna.
- La herramienta no registra bytes, secretos, URL ni nombres de archivo en su
  auditoría. El actor solo obtiene el original solicitado y metadatos mínimos;
  no se permite un volcado masivo implícito.
- El volumen usa cifrado de bloque administrado por el host. Claves y proceso
  de desbloqueo permanecen fuera del repositorio y de contenedores de
  aplicación. No se almacenan claves junto a los originales.

## Retención y borrado

- Cada artefacto vence exactamente 30 días después de su `capturedAt`, según
  UTC y el manifiesto T08-A. Un proceso de retención elimina bytes y registro
  de custodia; no cambia el informe, la puntuación ni el historial.
- El proceso no reutiliza la purga PostgreSQL de informes (ventana mínima de 90
  días). Registra recuentos y errores categóricos sin copiar contenido.
- Si el borrado falla, el artefacto no se presenta como eliminado: queda
  bloqueado para lectura ordinaria, se emite un diagnóstico operativo y se
  reintenta. La verificación comprueba ausencia del objeto y ausencia de
  referencias activas después del borrado.
- La eliminación criptográfica final del medio sigue el ciclo de vida
  operativo del volumen y sus claves; no sustituye al borrado por artefacto a
  30 días.

## Criterios de aceptación para la implementación de T08

1. Pruebas de contrato rechazan artefactos fuera de catálogo, mayores de 1 MiB,
   referencias ajenas al manifiesto, duplicadas o con datos extra.
2. Fixtures del clasificador admiten solo los formatos enumerados y rechazan
   bytes binarios, credenciales/tokens sintéticos, datos personales de prueba,
   MIME desconocido, entrada malformada y error interno; los casos dudosos
   producen metadata/huella sin bytes.
3. Pruebas concurrentes demuestran que la cuota de 16 MiB no se excede y que
   una escritura rechazada no altera originales ya aceptados.
4. Pruebas de permisos prueban que API, frontend, Luna y certificación no
   pueden leer ni enumerar originales; el worker solo puede escribir por el
   canal de alta y el lector requiere el grupo dedicado.
5. Pruebas de integración demuestran fallo cerrado si el volumen no está
   montado/cifrado según la señal operativa, el canal local no está disponible,
   faltan permisos o no se puede verificar la cuota.
6. Pruebas de retención demuestran vencimiento exacto a 30 días, borrado
   verificable, reintento sin falso éxito y no modificación del historial.
7. La auditoría de lecturas registra actor, hora, referencia y resultado, sin
   registrar bytes ni secretos.
8. El recorrido integrado conserva evidencia aceptada en el volumen dedicado,
   solo presenta proyecciones saneadas a Luna y conserva el informe tras el
   vencimiento del original.
9. La documentación humana de operación especifica provisión, desbloqueo,
   montaje, membresía, lectura auditada, alertas y recuperación sin exponer
   secretos.

## Decisiones confirmadas

- **2026-12-09 — Backend:** volumen cifrado dedicado en el host.
- **2026-12-09 — Cuota:** hasta 16 MiB de originales por run.
- **2026-12-09 — Lectores humanos:** grupo Linux dedicado gestionado por
  Operaciones; lectura mediante herramienta auditada; sin API pública ni acceso
  para Luna.
- Los informes históricos mantienen su retención actual, independiente de los
  originales.

## Límites aún no validados en producción

El repositorio no acredita el montaje cifrado, el aprovisionamiento de claves,
la herramienta de lectura ni la identidad/grupo del host real. Antes de activar
custodia en producción, el deploy debe validar esos pre-requisitos en el host
de Desarrollo Seguro. No se debe declarar almacenamiento de producción activo
hasta comprobarlos. La especificación no autoriza ampliar el alcance a
Grumphya u otros servicios.
