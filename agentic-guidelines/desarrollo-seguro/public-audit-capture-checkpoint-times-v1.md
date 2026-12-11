# Tiempos medidos de captura pública v1

## Alcance

Añadir tiempos UTC verificables a los hechos de captura para que C3 pueda
construir observaciones de Run e informe sin reutilizar `startedAt`,
`completedAt` ni inferir tiempos a partir de relojes monotónicos del navegador.
Solo afecta al perfil `public-audit-v1`; no cambia la auditoría privada ni los
contratos históricos.

## Fuente y forma

- El Worker de confianza asigna `observedAt` inmediatamente al recibir y
  validar cada snapshot de navegación correlacionado con `requestId`,
  `runId`, `snapshotId`, rama, fase, checkpoint y turno. Usa su reloj UTC
  inyectable (`Date`) para pruebas reproducibles. No acepta tiempo suministrado
  por la página, Chromium ni Luna.
- El snapshot retenido en memoria se representa como
  `{ snapshot, observedAt }`. La marca se conserva junto al checkpoint hasta
  que se proyectan los hechos y se descarta la captura.
- Todos los hechos correlacionados con ese snapshot/checkpoint comparten por
  defecto ese mismo `observedAt` del host. No se asigna una hora diferente a
  cada evento solo al proyectarlo o al recorrer arrays en Worker. Solo se usa
  una marca individual distinta si el productor tiene un reloj confiable en la
  frontera real de captura y la conserva correlacionada con ese hecho; en
  ausencia de ello, la hora compartida del snapshot es la hora contractual.
- Cada `PublicAuditCaptureCheckpointFactV1` incluye `observedAt: string | null`
  en UTC canónico. Un checkpoint `complete` requiere una marca válida; un
  checkpoint ausente/incompleto puede llevar `null` y conserva su causa.
- El parser rechaza marcas no canónicas o fuera del intervalo medido de
  captura. Marcas iguales en varios hechos son válidas cuando comparten el
  mismo snapshot/checkpoint; el orden temporal se valida como no decreciente.
  No expone valores monotónicos, offsets, datos del host ni tiempos crudos del
  navegador.

## Proyección

- La marca de una observación de fase/control corresponde al instante en que
  se recibió el checkpoint que completó la evidencia determinista necesaria;
  los hechos asociados heredan esa marca compartida salvo que exista una hora
  medida en la frontera de captura de un hecho individual.
- En `before_consent`, que contiene dos baselines, la observación agregada usa
  la marca posterior solo cuando ambas ramas (`reject` y `accept_withdraw`)
  están completas; así no presenta como disponible la comparación antes de
  haber medido ambos baselines.
- Si una fase tiene varios checkpoints contractuales, la marca de su
  observación agregada corresponde al último checkpoint necesario para ese
  control. No se asigna `observedAt` a controles desconocidos sin observación;
  se conservan etapa y causa en cobertura.
- La conversión de fase `after_withdrawal` a `withdrawn` conserva exactamente
  la marca medida del checkpoint correlacionado.
- Las respuestas HTTP individuales de la URL solicitada pueden llevar la marca
  del checkpoint que las observó. Esta versión no recorre enlaces del DOM ni
  demuestra por sí sola el origen interno de una URL.

## Privacidad y publicación

Las marcas existen únicamente en memoria y en Run/informe saneados junto a la
observación que explican. No se escriben en logs ni se usan para exponer
actividad detallada de terceros. La captura original sigue limitada a 16 MiB y
no se persiste.

## Aceptación TDD

1. Tests fijan el reloj host al recibir cada snapshot y verifican el orden
   temporal de checkpoints de ambas ramas.
2. Tests rechazan timestamps del sitio/modelo, inválidos, no canónicos,
   invertidos o fuera de `startedAt..completedAt`.
3. La agregación conserva ambas marcas basales; `before_consent` queda
   desconocido si falta cualquiera de las dos y no fabrica una hora.
4. Los controles multi-checkpoint se fechan con su checkpoint final medido;
   timestamps ausentes dejan la observación sin cifra/incompleta con causa.
5. El recorrido de captura integrado prueba que el timestamp generado por el
   host llega sin alteración al Run e informe validados.
6. No cambian DTO privados, URLs, historial legacy, scheduler, certificación,
   sello ni reglas de retención.
