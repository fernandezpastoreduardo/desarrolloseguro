# Lote P4 · observadores de visita a política y rechazo persistente

## Objetivo

Separar de `privacy-browser-observer.ts` dos operaciones de navegador que ya
tienen límites claros: inspeccionar el documento enlazado desde el aviso inicial
y observar si la elección de rechazo persiste después de recargar. El observer
principal conserva la secuencia y el ensamblado del resultado.

## Alcance

1. Crear `privacy-policy-link-browser-visit.ts` para la visita aislada al enlace
   elegido por `selectFirstEntryPolicyLink`. Reutilizará
   `capturePolicyLinkStateSnapshot`, `installRequestGate` y
   `verifyFirstEntryPolicyDocument`. Recibirá browser, observación inicial,
   gate, ledger y señal de cancelación; devolverá el mismo
   `FirstEntryPolicyLinkVisit`.
2. Crear `privacy-rejection-persistence-observer.ts` para
   `capturePersistedChoiceState`. Recibirá la página, gate y timeline y devolverá
   el mismo `PrivacyRejectionChoiceEvidence`, preservando el desarmado de
   escritura, la inspección de controles y el cálculo de estado.
3. La fachada llamará a ambos módulos en los mismos puntos y mantendrá el
   orden de fases, límites, aislamiento y composición del payload.

## Invariantes

- Sin cambios a estados, inferencias, criterios, puntuación, evidencia,
  persistencia ni texto público.
- En la visita a política, mantener: resultado cuando no existe enlace; `unknown`
  ante cancelación o presupuesto agotado; contexto Chromium aislado con la misma
  configuración; barrera de solicitudes compartida; snapshot previo; timestamp
  de navegación; verificación documental; espera de estabilización; snapshot
  posterior; completitud basada en lecturas de cookies y almacenamiento; captura
  del error como resultado unknown y cierre del contexto en `finally`.
- En la observación de rechazo, conservar el orden exacto: desarmar escritura,
  marcar fase `cmp_inspection`, derivar proveedores no esenciales desde el
  catálogo, inspeccionar controles, abrir gestión si corresponde, volver a
  inspeccionar, mapear toggles y resolver `rejected`/`not_rejected`/`unknown`
  con las mismas condiciones.
- Los módulos no registran valores de cookies ni de almacenamiento. Reutilizan
  los datos ya acotados del ledger y del timeline.
- No añadir dependencias ni cambiar `runFlow`.

## Criterios de aceptación

- Pruebas unitarias directas de la visita cubren ausencia de enlace, enlace
  existente, cancelación/presupuesto, lecturas completas e incompletas, error de
  navegación/captura y cierre del contexto.
- Pruebas unitarias directas de persistencia cubren rechazo demostrado, proveedor
  aún activo, estados desconocidos, ausencia de controles de preferencias, panel
  de gestión y toggles sin correspondencia.
- Las suites existentes del observer y de controles de proveedor siguen siendo
  pruebas de integración y conservan sus fixtures de cookies antes/después de
  abrir política y de recarga tras rechazo.
- Antes de CI, ejecutar en paralelo módulos y suites focalizadas; después Worker
  completo, quality, PostgreSQL, audit, Playwright, Lighthouse, LAB-01, LAB-04,
  Sonar y Trivy sobre el árbol final. Resolver diferencias localmente. Sin merge
  ni deploy durante P4.
