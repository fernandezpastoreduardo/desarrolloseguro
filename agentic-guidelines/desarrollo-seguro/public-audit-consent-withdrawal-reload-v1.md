# Recarga posterior a la retirada v1

## Alcance

La sesión de captura pública puede recargar una sola vez después de una acción de retirada cuyo clic se aplicó y produjo una captura completa `after_withdrawal` de turno 4. La recarga captura la misma página, contexto Chromium, sesión CDP, proxy y request gate; devuelve `after_withdrawal_reload` de turno 5.

## Comportamiento

- La orden `reload_after_withdrawal` queda correlacionada con `requestId`, fase `after_withdrawal`, turno 4 y `snapshotId` exacto. Se rechazan comandos repetidos, stale, de otra fase/turno, con campos adicionales o sin retirada aplicada.
- Se permite como máximo una recarga. No abrir preferencias, cambiar controles, volver a aceptar/rechazar, rellenar campos, enviar formularios ni ejecutar otra acción del sitio.
- La observación posterior usa la fase de consentimiento `after_withdrawal_reload`; las nuevas solicitudes permanecen en la fase de red `withdrawn`. No inventar eventos de red si no hubo peticiones.
- Una navegación o captura esencial incompleta/failed produce estado incierto con etapa y causa allowlisted; no se devuelve un snapshot publicable como completo.
- La recarga por sí sola no prueba persistencia, no justifica `evaluated` y no genera una nota. La ausencia de banner, cookies o tráfico no equivale a retirada persistida.
- La fase y comando son exclusivos de la sesión pública. No modificar rutas, políticas, datos, dependencias, eventos `privacy` ni pruebas privadas.

## Aceptación

1. El parser valida correlación estricta del comando de recarga y permite una sola transición turno 4 → turno 5.
2. Pruebas runner/runtime cubren `after_withdrawal` → recarga → `after_withdrawal_reload`, rechazan reload sin una retirada aplicada y cierran de forma segura ante fallo.
3. La integración con Chromium demuestra que se recarga la misma pestaña/contexto una vez, conserva el proxy/observador y captura la fase posterior sin realizar clics adicionales.
4. El resultado nunca afirma que la retirada persistió; auditoría privada y contratos históricos permanecen sin cambios.

## Fuera de alcance

La lectura determinista de toggles conocidos tras recarga, su asociación con proveedor, la gestión granular, puntuación, persistencia/API y publicación del informe requieren especificaciones y verificaciones separadas.
