# Verificación pública de persistencia de retirada v1

## Alcance

Evaluar de forma determinista el estado de los controles de consentimiento después de una recarga `after_withdrawal_reload` de turno 5. El resultado solo puede ser `evaluated` cuando una captura completa demuestra que todos los toggles observables están apagados y cada uno coincide sin ambigüedad con un proveedor público conocido dentro del catálogo versionado que se usó para ese análisis.

## Fuente y vínculo de identidad

- Recibir el `ProviderCatalogSnapshot` leído una vez para el mismo análisis. Conservar su `catalogVersion`; validar el hash de facts, reglas y source receipts antes de usarlo. No volver a consultar el catálogo activo para interpretar una evidencia histórica.
- Considerar solo los IDs canónicos presentes en `PUBLIC_SERVICE_PROVIDER_INFO` de Core y cuyo `displayName` coincide con ese mismo catálogo. Rechazar facts `dst_*`, providers descubiertos no atribuidos y nombres alterados.
- Para cada proveedor aceptado, exigir un source receipt de servicio (`providerId`, URL canónica `serviceSourceUrl`, `status: seeded|fetched`, y hash no nulo para `fetched`). Devolver el ID/versionado de esa fuente junto con la evaluación.
- Resolver controles por igualdad exacta del nombre accesible normalizado contra el nombre canónico. No usar coincidencias parciales, heurísticas de host/IP, IA ni nombres inferidos.

## Captura y decisión

- El snapshot debe estar ligado al request exacto, tener fase `after_withdrawal_reload`, turno 5 y navegación/timeline/consent UI completas.
- Capturar todos los nodos accesibles `checkbox` y `switch` y marcar si cada control tiene exactamente un locator accesible visible. Captura incompleta, visibilidad desconocida, locator duplicado, nombre sin proveedor canónico, proveedor duplicado ambiguo, estado `checked` ausente o catálogo/fuente no verificable produce `unknown` con causa concreta.
- Sin toggles comprobables, producir `unknown`; no concluir persistencia a partir de banner ausente, cookies ausentes, tráfico ausente o rechazo aplicado.
- Si al menos un toggle canónico, visible y con estado conocido continúa activado, devolver `evaluated` y `withdrawalPersistedAfterReload: false`.
- Si hay uno o más toggles comprobables, todos canónicos y visibles, todos con `checked: false`, y ninguno desconocido, devolver `evaluated` y `withdrawalPersistedAfterReload: true`.
- El evaluador es de solo lectura. No abre preferencias, cambia toggles, guarda, recarga ni interactúa con controles del sitio.
- No incluir etiquetas brutas, capturas, cookies, valores de storage ni texto no confiable en el resultado. Sí registrar fase, causa, conteos, provider IDs, source IDs y `catalogVersion`.
- Mantener la auditoría privada y sus módulos/contratos intactos; el flujo público no importa `privacy-*` ni modifica sus datos.

## Aceptación

1. Resolver igualdad canónica exacta, normalización segura, duplicados, proveedores desconocidos, `dst_*`, receipts ausentes o inválidos y versión/hash de catálogo incorrectos.
2. Evaluador: todas las opciones comprobables apagadas producen persistencia verificada; alguna activada produce no persistida; faltas, incompletitud o ambigüedad producen `unknown`.
3. La captura de UI marca visibilidad accesible con una comprobación exacta y única; no serializa selectores, HTML, IDs CDP ni valores de controles.
4. Integración Chromium: tras retirada y segunda recarga, un fixture catalogado con toggle apagado acredita persistencia; toggle activo, etiqueta no catalogada, duplicado, invisibilidad, estado no disponible y captura incompleta no acreditan éxito.
5. Suite privada de consentimiento, egress, contratos, runtime y persistencia pasa sin modificaciones de su comportamiento.

## Límites

Este incremento no abre automáticamente un panel granular, no cambia toggles, no guarda nuevas preferencias y no añade heurísticas para alias. Las etiquetas que no coinciden exactamente se quedan en `unknown` hasta que exista una ampliación explícita y versionada del catálogo público.
