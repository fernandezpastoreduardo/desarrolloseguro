# Cableado de las reglas Microsoft Ads y Adobe Analytics en la captura V2

Estado: implementada en T4 de la noche (2026-12-24), con la bandera apagada por defecto y sin activarla en compose. Implementa la tarea T4 de la noche. Cierra el pendiente «Conectar la regla a los hechos de navegador» de `public-audit-v2-adobe-analytics.md` y de `public-audit-v2-microsoft-ads-id-sync.md`.

No cambia las reglas aprobadas (`privacy-tracker-adobe-analytics.ts`, `privacy-tracker-microsoft-ads-id-sync.ts`): ni sus literales, ni sus hosts, ni sus rutas, ni sus clasificaciones.

## Alcance

1. **Contrato de captura.** Cada evento de red del `PrivacyRequestTimeline` puede llevar `trackerQueryParams`: la lista, sin valores, de los parámetros de consulta de la lista blanca (`mid`, `aid`, `vid`, `Red3`) cuyo valor no está vacío tras recortar espacios. Son nombres de parámetro, nunca valores.
2. **Paso de evidencia a las reglas.** Un módulo puro reconstruye, a partir del evento ya saneado (origen, ruta normalizada y nombres presentes), una entrada que las reglas existentes clasifican. No se guarda ninguna URL completa adicional.
3. **Flag apagado por defecto.** La captura de `trackerQueryParams` y el reconocimiento solo actúan si el flag está activado. Con el flag apagado el evento es idéntico al de hoy (sin campo nuevo).

Fuera de alcance: presentar hallazgos en el informe o en la nota (depende de una especificación de presentación propia); penalizar; declarar exenciones; cambiar el gate de egress; capturar cuerpos de petición; verificar dominios propios (sigue «tecnología no confirmada», sin acreditar Adobe); activar el flag en producción; el consentimiento de Didomi u otras tareas.

## Contrato de captura

- Nombre del campo: `trackerQueryParams`. Tipo: `string[]` opcional; solo aparece cuando el flag de captura está activo, incluso si está vacío (`[]`).
- Valores permitidos: exclusivamente `mid`, `aid`, `vid`, `Red3`, sensibles a mayúsculas, sin duplicados. Cualquier otro valor invalida el evento en `parsePrivacyBrowserObservation` (error `executor_response_invalid`).
- Eventos históricos sin el campo siguen siendo válidos.
- La URL registrada (`url`) mantiene su saneado actual: sin query, sin hash, sin credenciales, segmentos redactados.
- Las peticiones cuya URL no se pueda parsear no producen evento (comportamiento actual).

## Recorrido integrado y consumidor

- Captura: `privacy-browser-executor-entrypoint.ts` lee `DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED` (`privacy-tracker-capture-config.ts`) y lo pasa como `trackerCapture` a `observePrivacyAndPerformance` → `observePrivacyBehavior` → `runFlow` y `runPolicyLinkVisit` → `new PrivacyRequestTimeline({ trackerCapture })`.
- Contrato: la observación se valida con `parsePrivacyBrowserObservation` en el coordinador (`docker-runtime-coordinator-runner.ts`), sin cambios en su validación.
- Reconocimiento: `privacy-tracker-observation-recognition.ts` aplica `recognizeTrackerRequests` a los eventos de `initial`, `accept`, `reject` e `informationNoticeAcknowledgement` de la observación validada.
- Consumidor actual: el coordinador escribe `{ type: "tracker_recognition", recognitions }` en stderr **solo** con la bandera encendida y `DS_LAB_RUN_ID` definido (diagnóstico de laboratorio, mismo patrón que el diagnóstico de privacidad). Con la bandera apagada no escribe nada.
- Fuera de este consumidor: el informe V2 (`public-audit-v2-browser-processor.ts`) no lee `trackerQueryParams`; su observación (`PublicAuditV2BrowserObservation`) no contiene eventos de red. Conectar el reconocimiento al informe requiere especificación propia de presentación.
- Reenvío al navegador: `privacyBrowserArguments(name, network, image, trackerCaptureEnabled = false)` (`runtime-container-arguments.ts`) añade `--env DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED=true` justo antes de la imagen solo cuando la bandera está encendida. Con la bandera apagada los argumentos son idénticos a los de `main`.
- El coordinador valida la bandera al arrancar (`resolvePublicAuditV2TrackerCaptureEnabled` en `runtime-coordinator-entrypoint.ts`; un valor inválido aborta antes de abrir el socket) y la pasa a la fábrica de sesiones como `privacyTrackerCaptureEnabled`, que solo afecta al navegador de privacidad V1 (`observePrivacy`).
- Compose: `compose.production.yaml` declara `DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED: ${DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED:-false}` en el servicio del coordinador. Por defecto vale `false`; no se enciende en ningún archivo.

## Reconocimiento

- Entrada: un evento con `url` saneado y `trackerQueryParams`.
- Se construye una URL sintética `url` + `?` + `<nombre>=1` por cada parámetro presente. El valor `1` es un marcador: las reglas solo comprueban que el valor no esté vacío y nunca publican valores.
- Se llama a `classifyAdobeAnalyticsRequest` y a `classifyMicrosoftAdsIdSyncRequest` sin modificarlas.
- Salida: por cada evento con alguna clasificación, `{ phaseAtStart, hostname, adobeAnalytics, microsoftAds }` con las clasificaciones de las reglas (sin valores ni URL completa).
- Con el flag apagado el reconocimiento devuelve lista vacía.

## Flag

- Constante única `TRACKER_CAPTURE_ENABLED_BY_DEFAULT = false`, en `privacy-tracker-query-params.ts`.
- `PrivacyRequestTimeline` acepta la opción `{ trackerCapture?: boolean }`; por defecto usa la constante.
- Variable de entorno `DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED` (mismo patrón que los `DS_PUBLIC_AUDIT_V2_*`): sin variable vale la constante (`false`); `true` o `false` son los únicos valores válidos; cualquier otro lanza `public_audit_v2_tracker_capture_flag_invalid` y aborta antes de capturar o reconocer.
- El observador recibe la opción `trackerCapture` (no la lee del entorno); la lectura del entorno ocurre solo en el ejecutor y en el coordinador.
- Activar el flag exige decisión explícita del desarrollador. No está activado en compose ni en ningún archivo de despliegue.

## Diagnóstico

- Sin valores por defecto que escondan errores: un `trackerQueryParams` inválido falla la validación del contrato, no se descarta en silencio.
- Las reglas no lanzan; el adaptador tampoco.

## Criterios de aceptación

1. Con el flag apagado, un evento capturado no contiene `trackerQueryParams` y el recorrido existente no cambia (pruebas actuales en verde).
2. Con el flag encendido, `https://data.adobedc.net/b/ss/rsid/1/x?mid=abc&aid=` produce `trackerQueryParams: ["mid"]` y ningún valor; el reconocimiento da `adobeAnalytics.status === "confirmed"` con tipo `ecid`.
3. `https://c.bing.com/c.gif?vid=abc&Red3=1` produce `microsoftAds.confidence === "high"`; sin `Red3`, `candidate`.
4. Un parámetro fuera de la lista blanca (p. ej. `email`) no aparece en `trackerQueryParams`.
5. El contrato rechaza nombres fuera de la lista, duplicados, tipos no array y elementos no cadena.
6. El recorrido integrado (`PrivacyRequestTimeline` → serialización → `parsePrivacyBrowserObservation` → reconocimiento) devuelve la clasificación esperada y la serialización no contiene valores de identificador ni el string `secret`.
7. Con la bandera apagada, el recorrido completo no añade ningún campo ni reconocimiento: los eventos no tienen `trackerQueryParams` y el reconocimiento devuelve lista vacía.
8. La variable de entorno solo acepta `true`/`false`; cualquier otro valor falla con `public_audit_v2_tracker_capture_flag_invalid`. Sin variable, vale la constante (apagada).
9. El ejecutor pasa `trackerCapture` al observador (prueba de cableado con un observador sustituto).
10. Argumentos del navegador de privacidad: con la bandera apagada, `privacyBrowserArguments` devuelve exactamente los de `main` (sin `--env`); encendida, añade `--env DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED=true` antes de la imagen y nada más cambia. Un valor inválido de la bandera impide arrancar el coordinador.
11. `compose.production.yaml` declara la bandera en el coordinador con valor por defecto `false`; la comprobación de política (`scripts/test-development-security-compose-policy.mjs`) lo verifica.

## Textos

No se añaden textos públicos nuevos. Las clasificaciones reutilizan los literales ya aprobados por el dictamen; no hay textos pendientes del abogado en esta tarea.
