# Lote P4: políticas de descubrimiento del catálogo de proveedores

## Objetivo

Separar de `persistence/src/provider-catalog-store.ts` la normalización segura
de entradas de descubrimiento y la construcción/combinación de hechos de
proveedor. El store conserva la orquestación, los límites de reintento, las
consultas SQL y la activación de versiones. El informe y el catálogo legal deben
mantener exactamente el comportamiento actual.

## Alcance e invariantes

1. **Contrato y normalización de descubrimiento**: extraer los tipos de
   `ProviderDiscoveryEvidence`, `ProviderDiscoveryDocument`,
   `ProviderDiscoveryInput` y `ProviderDiscoveryResult`, y la validación y
   normalización de `normalizeProviderDiscovery` y sus helpers puros a
   `provider-discovery-input-policy.ts`. El módulo debe validar límites, claves
   permitidas, fechas, identificadores, URLs HTTPS públicas, destinos, textos,
   listas, documentos y hechos declarados; conservar canonicalización de URL,
   redacción de datos sensibles, truncado, deduplicación y errores actuales.
2. **Proyección y merge de hechos descubiertos**: extraer
   `createDiscoveredProvider`, `mergeDiscoveredProvider` y sus parsers/helpers
   puros a `provider-discovery-facts-policy.ts`. Debe conservar la política
   actual de identidad, límites de alias/productos/evidencias/documentos/hechos,
   merge idempotente, conflictos por `sourceId`, documento y hecho, asociación
   con receipts, estados de documentación y forma de los hechos persistidos.
   Evidencias con el mismo `sourceId` solo ignoran `capturedAt` al comparar;
   documentos existentes conservan la identidad de kind/title/url y receipt
   title/url/status/hash; hechos se identifican por `(documentId, factId)` y un
   valor diferente produce conflicto. No mezclar canonicalizadores: la URL de
   evidencia elimina query y fragmento; la URL documental sigue su contrato
   previo. Los arrays conservan orden y alias/productos se deduplican por primera
   aparición. No añadir `discoveryMethod` al metadato persistido ni al receipt.
3. **Fachada SQL**: `PostgresProviderCatalogStore.recordDiscoveredProvider`
   mantiene la orquestación de seed/read, límite de proveedores, tres intentos
   frente al cambio concurrente de versión, cálculo del snapshot, llamada a las
   funciones SQL y sus errores. No mover ni cambiar SQL, transacciones,
   restricciones, catálogo legal, scheduler ni versión del catálogo.

## Criterios de aceptación

- Los dos módulos nuevos admiten pruebas unitarias independientes para entradas
  válidas, normalización, límites, rechazo y conflictos; las pruebas existentes
  de `provider-catalog-store.spec.ts` siguen siendo el oráculo del contrato
  integrado sin duplicarlas mediante inspección de código fuente.
- Añadir o confirmar una prueba PostgreSQL que recorra registro de proveedor
  descubierto, lectura del snapshot activo y verificación de hechos/documentos
  persistidos. Si el harness actual no permite probar estas funciones SQL de
  forma aislada y efímera, documentar la limitación y añadir la prueba al harness
  PostgreSQL existente, sin tocar datos persistentes de desarrollo.
- Revisar por separado el caso en que llega un hecho nuevo para un documento ya
  existente y no cambia `changed`. No modificarlo por accidente en la extracción:
  el comportamiento esperado debe definirse antes de una corrección porque afecta
  a los hechos disponibles para comparaciones posteriores.
- Ejecutar por separado las suites de ambos módulos y la suite de Persistencia;
  después ejecutar los gates integrados requeridos por P4 una sola vez sobre el
  árbol final, incluyendo el recorrido que persiste y presenta el informe.
- Preservar todos los resultados previos de validación, mensajes de error,
  serialización, orden de arrays, hashes, documentos y receipts. No modificar
  payloads, conclusiones jurídicas, estados, puntuaciones ni el tratamiento de
  proveedores externos.
- Sin dependencias nuevas, estilos, despliegues ni cambios a Grumphya u otros
  servicios durante P4.
