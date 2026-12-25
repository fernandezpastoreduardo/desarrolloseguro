# Localizador de consentimiento V2 (CUB2): visibilidad, cobertura y mecanismo

Estado: implementado detrás de `DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED`. **Apagada por defecto**; no se enciende en
ningún despliegue hasta aprobación expresa. Con la bandera apagada, la captura y la decisión del paso de rechazo son las
de la versión anterior (igualdad comprobada por pruebas).

## Alcance

Con la bandera encendida, el paso de rechazo (`public-audit-v2-consent-reject-step.ts`) pide a la captura de consentimiento
que mida cada botón o enlace que cumple la lista cerrada de rechazo (por nombre normalizado o identificador DOM):

- **Caja** en píxeles CSS, **opacidad efectiva** (producto de las opacidades de los ancestros), **visibilidad** calculada.
- **Cobertura**: `centerCovered` es verdadero si el elemento superior en el centro de la caja no es el control ni un
  descendiente suyo.
- **`mechanismKey`**: ruta de etiquetas y posiciones entre hermanos desde `body` hasta el contenedor de consentimiento más
  cercano (diálogo, `aria-modal` o contenedor con marca de consentimiento). Sin contenedor, `null`. Es una clave interna:
  no contiene texto, identificadores ni clases de la página y nunca se publica.

## Reglas

1. Un control **oculto** no cuenta como candidato (la regla de visibilidad mínima existente se aplica con la medición).
2. **Fallo seguro**: si la lectura de un control falla o su forma no es la esperada, el control cuenta como no visible y sin
   mecanismo. Nunca se elige por defecto.
3. La visibilidad se evalúa contra el viewport de la captura (`viewport` de la misma captura).
4. La ambigüedad se describe con el mismo criterio que el localizador (`describePublicAuditV2RejectAmbiguity`), ahora con
   posiciones y recuentos medidos.
5. Los controles sin rol (DIV) siguen verificados por su propio lector; no llevan medición adicional.

## Criterios de aceptación

- Con la bandera apagada: la captura no recibe la opción `measureControls` y la decisión no cambia (pruebas de igualdad).
- Con la bandera encendida: dos candidatos del mismo mecanismo, uno visible y otro oculto, producen un clic sobre el visible.
- Una lectura CDP fallida deja el control no visible y libera el objeto remoto.

## Detalle de la ambigüedad en el informe (CUB2 C)

Solo con la bandera encendida y **dos candidatos a rechazar en el mismo gestor** (`candidateCount` 2, `mechanismCount` 1,
`tieReason` `multiple_candidates_same_mechanism`), el informe declara la limitación `consent_reject_control_ambiguous`
sobre el control `DS-CONSENT-01` (alcance `control`). Texto aprobado B6 del dictamen 40. Cualquier otra forma de
ambigüedad no entra en el informe; el detalle completo sigue solo en el diagnóstico interno.

- Orden de despliegue: primero los lectores (core acepta la limitación, web la etiqueta), después el productor.
- Informes anteriores siguen siendo válidos: el código es una alternativa más del parser.
- Con la bandera apagada el informe es el de siempre (igualdad comprobada por pruebas).

## Lo que no hace

- No cambia el informe publicado salvo esa limitación, ni el texto visible fuera de ella.
- No pulsa ningún control nuevo: la única acción sigue siendo el clic de rechazo validado por la acción V1.
- No añade dominios al laboratorio; el uso en laboratorio está en `informes/CUB2.md`.

**Activación (2026-12-25, autorizada por el usuario; LOTE4B):** `DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED` queda `true` por defecto en `compose.production.yaml` (coordinador y worker). Sustituye lo dicho sobre no encenderla en ningún despliegue. En código sigue apagada.
