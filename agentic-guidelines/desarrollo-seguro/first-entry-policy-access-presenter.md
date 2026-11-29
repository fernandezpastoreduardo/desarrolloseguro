# Presentador del acceso inicial a información legal

## Objetivo

Extraer la representación del resultado de acceso a información legal durante la
primera visita para que pueda verificarse sin montar el portal completo.

## Alcance

- Crear `FirstEntryPolicyAccessSection` como presentador independiente del
  resultado `FirstEntryPolicyAccess`.
- Mantener textos, orden, estados, enlaces, detalles de visita y evidencia de
  cookies/almacenamiento exactamente como aparecen actualmente.
- Mostrar por separado el estado del enlace, solicitud de consentimiento,
  cookie de terceros, ubicación del enlace, acceso al documento y almacenamiento
  no esencial detectado.
- Mantener evidencia de la visita al enlace legal, incluidas capturas antes y
  después de navegar.

## Fuera de alcance

- Cambiar política jurídica, reglas de evaluación, criterios, decisiones,
  puntuación, contrato API, persistencia o adquisición de evidencia.
- Modificar textos visibles, estilos, rutas, comportamiento de enlaces o
  dependencias.
- Cambiar qué evidencia se considera suficiente o atribuir finalidad a una
  cookie por su nombre.

## Criterios de aceptación

1. El componente puede probarse directamente sin montar `PublicScanPortal`.
2. Las pruebas independientes cubren evidencia con consentimiento, ausencia de
   consentimiento con enlace de privacidad, enlace ausente con cookies de
   terceros y estado técnico no determinado.
3. Se verifican los enlaces registrados y la presentación de inventarios de la
   visita al documento, sin mostrar valores de cookies.
4. La suite del portal mantiene cobertura de integración.
5. El diff no cambia conclusiones, evaluación ni texto visible.
