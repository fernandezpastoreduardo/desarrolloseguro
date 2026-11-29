# Presentador del inventario de cookies por fases

## Objetivo

Separar la presentación del inventario de cookies por fase del portal, para
probar por sí misma lo que se observó en la primera visita, el rechazo y la
aceptación.

## Alcance

- Extraer `PrivacyCookieAuditSection` a un componente independiente que reciba el
  resultado ya calculado de `PrivacyAssessment.evidence.cookieAudit`.
- Mantener las secciones actuales: primera visita, rechazo en perfil limpio y
  aceptación en perfil limpio; mostrar el recuento y cookies disponibles en cada
  etapa, las coincidencias de catálogo y sus fuentes oficiales.
- Mantener distinción entre etapa sin resultado, inventario incompleto y lectura
  completa, incluido el caso en que una captura muestre solo parte del recuento.
- Conservar textos, orden, marcado semántico, clases y enlaces actuales.
- Mantener presentación independiente de las decisiones jurídicas, atribución,
  puntuación y ensamblado de criterios.

## Fuera de alcance

- Cambiar observación del navegador, catálogo, clasificación de cookies, reglas
  legales, estados o puntuaciones.
- Cambiar el contrato API, persistencia, estilos o dependencias.
- Modificar el mensaje visible del bloque o convertir un estado sin resultado en
  un resultado favorable.

## Criterios de aceptación

1. El componente se importa y prueba sin cargar `PublicScanPortal`.
2. Las pruebas verifican recuentos y datos de cada flujo, cookies catalogadas y
   no catalogadas, enlaces a fuentes oficiales, fase no capturada e inventario
   incompleto.
3. Las pruebas de integración del informe siguen cubriendo su representación en
   el portal.
4. El diff no modifica la evaluación ni el contenido visible existente.
5. Se ejecutan el módulo aislado y la suite integrada del portal.
