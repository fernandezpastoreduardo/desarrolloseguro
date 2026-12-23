# Cableado de las reglas Microsoft Ads y Adobe Analytics en la captura V2

Estado: especificación (2026-12-24). Implementa la tarea T4 de la noche. Cierra el pendiente «Conectar la regla a los hechos de navegador» de `public-audit-v2-adobe-analytics.md` y de `public-audit-v2-microsoft-ads-id-sync.md`.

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

## Reconocimiento

- Entrada: un evento con `url` saneado y `trackerQueryParams`.
- Se construye una URL sintética `url` + `?` + `<nombre>=1` por cada parámetro presente. El valor `1` es un marcador: las reglas solo comprueban que el valor no esté vacío y nunca publican valores.
- Se llama a `classifyAdobeAnalyticsRequest` y a `classifyMicrosoftAdsIdSyncRequest` sin modificarlas.
- Salida: por cada evento con alguna clasificación, `{ phaseAtStart, hostname, adobeAnalytics, microsoftAds }` con las clasificaciones de las reglas (sin valores ni URL completa).
- Con el flag apagado el reconocimiento devuelve lista vacía.

## Flag

- Constante única `TRACKER_CAPTURE_ENABLED_BY_DEFAULT = false`, en `privacy-tracker-query-params.ts`.
- `PrivacyRequestTimeline` acepta la opción `{ trackerCapture?: boolean }`; por defecto usa la constante. El observador de navegador no cambia y hereda el valor por defecto.
- Activar el flag exige decisión explícita del desarrollador.

## Diagnóstico

- Sin valores por defecto que escondan errores: un `trackerQueryParams` inválido falla la validación del contrato, no se descarta en silencio.
- Las reglas no lanzan; el adaptador tampoco.

## Criterios de aceptación

1. Con el flag apagado, un evento capturado no contiene `trackerQueryParams` y el recorrido existente no cambia (pruebas actuales en verde).
2. Con el flag encendido, `https://data.adobedc.net/b/ss/rsid/1/x?mid=abc&aid=` produce `trackerQueryParams: ["mid"]` y ningún valor; el reconocimiento da `adobeAnalytics.status === "confirmed"` con tipo `ecid`.
3. `https://c.bing.com/c.gif?vid=abc&Red3=1` produce `microsoftAds.confidence === "high"`; sin `Red3`, `candidate`.
4. Un parámetro fuera de la lista blanca (p. ej. `email`) no aparece en `trackerQueryParams`.
5. El contrato rechaza nombres fuera de la lista, duplicados, tipos no array y elementos no cadena.
6. El recorrido integrado (`PrivacyRequestTimeline` → contrato → reconocimiento) devuelve la clasificación esperada y la serialización no contiene valores de identificador ni el string `secret`.

## Textos

No se añaden textos públicos nuevos. Las clasificaciones reutilizan los literales ya aprobados por el dictamen; no hay textos pendientes del abogado en esta tarea.
