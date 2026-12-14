# Observación de retirada del consentimiento v1

## Alcance

La fase de aceptación debe permitir observar, en el mismo contexto ya aceptado y recargado, si la persona puede retirar después el consentimiento. La retirada se ejecuta solo con controles visibles identificados como controles de consentimiento, y se documenta dentro de la observación de aceptación.

## Comportamiento

- Tras aceptar y recargar, inspeccionar controles del CMP y ofrecer retirada usando una acción explícita de rechazo o preferencias.
- Si se abre la gestión granular, identificar toggles por el catálogo de proveedores, apagar los que estén activos y guardar solo cuando todos los toggles visibles sean reconocibles y seguros.
- No enviar formularios ajenos al CMP. No ejecutar altas, pagos, mensajes, borrados ni otras acciones destructivas. No enviar datos de persona.
- Registrar snapshots y cronología antes de retirar, después de la acción y tras recargar, junto con conteos de acciones, estado técnico y causa de incompletitud.
- Verificar persistencia después de recargar mediante el estado visible de los toggles conocidos. Si el CMP no expone un estado verificable, marcar `unknown`; no inferir retirada por ausencia de cookies ni por desaparecer un banner.
- Capturar la cronología con fase `after_withdrawal` y reutilizar el gate y proxy del job. Los datos públicos siguen saneados.
- La evidencia de retirada es opcional al leer observaciones históricas, pero el observador nuevo siempre la incluye cuando la aceptación se evaluó; será `not_applicable` cuando no exista consentimiento que retirar, `unknown` si no puede verificarse y `evaluated` solo con retirada persistida comprobable.

## Aceptación

1. Un fixture Chromium acepta, abre la gestión granular, apaga un proveedor sintético, guarda, recarga y confirma que sigue apagado; queda una cronología distinta por fase.
2. Controles desconocidos, toggles no mapeados, acción insegura o estado de persistencia no verificable producen `unknown` con causa concreta, nunca éxito.
3. Las pruebas prueban que no se activan formularios no pertenecientes al CMP ni se filtran valores de cookies/storage.
4. El contrato de salida valida evidencia nueva y sigue aceptando respuestas históricas sin la fase opcional; auditoría privada y rutas no cambian.

## Límites

Una opción directa de «rechazar» sin estado granular verificable no basta por sí sola para afirmar que la retirada persistió; se observa como `unknown` salvo que una comprobación independiente lo demuestre. Esta fase no captura todavía cuerpos brutos ni reemplaza la custodia de T08.
