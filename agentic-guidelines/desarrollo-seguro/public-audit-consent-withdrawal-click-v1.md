# Acción segura de retirada de consentimiento v1

## Alcance

Este incremento conecta una sola acción explícita de retirada con la sesión pública aceptada después de la recarga (snapshot `accepted`, turno 3). Solo autoriza un control `withdraw` o `reject_all` propuesto por la interpretación Luna vinculada al snapshot exacto y con certeza `confirmed`. La acción consiste en un único clic accesible y revalidado.

## Comportamiento

- El comando queda correlacionado con `requestId`, turno 3 y `snapshotId` del snapshot aceptado recargado. Se rechazan campos adicionales, fases, turnos, snapshots y selecciones no coincidentes.
- La política es determinista y fail-closed. Requiere captura completa, interpretación válida y exactamente un control de retirada o rechazo total confirmado. `manage_preferences`, controles ambiguos y cualquier otro intent no autorizan un clic en este incremento.
- Antes de actuar, recapturar la interfaz y comprobar fase, completitud, índice, rol, etiqueta, visibilidad, estado habilitado y coincidencia única del locator accesible exacto.
- Ejecutar como máximo un clic. No enviar formularios, no rellenar datos personales, no ejecutar acciones de cuenta, compra, publicación ni eliminación.
- El resultado `applied` significa únicamente que el clic terminó sin error observable. No demuestra persistencia ni retirada efectiva. Un fallo después de iniciar el clic se clasifica como `uncertain`; toda incertidumbre impide afirmar éxito.
- Tras el clic, capturar el estado y cronología con fase `after_withdrawal` en el mismo contexto/gate. No marcar retirada persistida ni producir una observación `evaluated` en este incremento.
- La acción y los nuevos eventos pertenecen exclusivamente a la sesión de auditoría pública. No alterar políticas egress privadas, eventos `privacy`, rutas, autenticación, datos ni pruebas privadas.

## Aceptación

1. Contrato: acepta solo una orden correlacionada con snapshot aceptado de turno 3 y rechaza payload extra, stale o de fase/turno diferente.
2. Política: autoriza exactamente un control `withdraw` o `reject_all` confirmado; rechaza interpretación inválida, incompleta, ambigua, no confirmada, `manage_preferences` y controles no accionables.
3. Acción: revalida captura y locator accesible exacto; nodos cambiados/duplicados, ocultos/deshabilitados, captura incompleta, cancelación y errores no se convierten en éxito.
4. Sesión: acepta → recarga → snapshot aceptado turno 3 → una acción → captura posterior; nunca emite `evaluated` ni evidencia de persistencia.
5. La integración con Chromium demuestra que se ejecuta únicamente el control de consentimiento autorizado y conserva el rechazo inicial y la ruta privada.

## Fuera de alcance

Abrir preferencias granulares, apagar toggles, guardar ajustes, recargar después de retirar, verificar persistencia, modificar la rúbrica o conectar observaciones a persistencia/API quedan para incrementos posteriores definidos antes de su implementación.
