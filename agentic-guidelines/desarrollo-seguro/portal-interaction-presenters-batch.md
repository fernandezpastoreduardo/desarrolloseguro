# Lote P4: presentadores de interacción del portal

## Objetivo

Separar tres vistas de presentación del portal público para reducir la
responsabilidad de `public-scan-portal.tsx` y comprobar cada módulo por separado.
El portal mantiene la adquisición de datos, estados, autorización, normalización
de URL, callbacks y decisiones de flujo.

## Alcance

1. `DomainSearchForm`: presenta el campo y botón de consulta. Recibe el valor,
   estado de carga, error y callbacks del portal; no valida ni normaliza URL, no
   navega ni solicita informes.
2. `AnalysisRequestPanel`: presenta confirmación de autorización, estado de
   solicitud y reintento. Recibe el estado y callbacks; no solicita ni reintenta
   por su cuenta, y no cambia qué estados permiten reintento.
3. `AspectProgress`: presenta las cuatro fases y su etiqueta visual desde el
   progreso recibido. No decide el estado de ninguna auditoría ni calcula
   progreso.

## Invariantes

- Mantener literalmente las etiquetas, mensajes, clases CSS, atributos accesibles,
  orden de elementos, comportamiento del formulario y estados actuales.
- Conservar IDs de campo/error y su relación con `aria-describedby`,
  `aria-errormessage` y los anuncios visibles.
- `AnalysisRequestPanel` conserva ocultación para `loading`, `queued` y `running`,
  autorización desmarcada por defecto, habilitación condicional y estados con
  botón de reintento.
- `AspectProgress` mantiene el orden Ética, Privacidad, Seguridad, Rendimiento;
  si no hay progreso, los cuatro estados son `pending`; los completados no llevan
  spinner y no están ocupados.
- Sin cambios en lógica legal, contratos de API, solicitudes HTTP, persistencia,
  criterios, puntuaciones, rutas ni estilos Sass.
- Sin dependencias nuevas.

## Verificación y aceptación

- Cada presentador tiene pruebas directas de contenido, estados y accesibilidad.
- La suite del portal confirma integración sin diferencias funcionales.
- `ci:verify quality`, PostgreSQL, auditoría de dependencias, sandbox, E2E y
  Lighthouse se ejecutan una vez al final del lote agrupado; LAB-01, LAB-04,
  Sonar y Trivy se ejecutan sobre las imágenes finales antes del push.
- La revisión confirma que las decisiones permanecen en el portal y que el diff
  no cambia salidas visibles ni contratos.
