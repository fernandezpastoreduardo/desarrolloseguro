# Presentador de incumplimientos legales de cookies

## Objetivo

Separar la presentación de los incumplimientos legales acreditados por cookies
del componente del portal, para que esa responsabilidad pueda verificarse sin
ejecutar todo el portal.

## Alcance

- Mover a un componente independiente la sección que representa
  `LegalCookieFinding[]`.
- Mantener el mismo orden y mostrar título, descripción, preceptos, autoridad,
  máximo legal previsto, hechos observados, atribución corroborada o bloqueo del
  auditor y enlaces a fuentes oficiales.
- Mantener el mismo marcado semántico, clases CSS, etiquetas accesibles y texto
  visible existente.
- Consumir los hallazgos ya evaluados; el presentador no clasifica cookies, no
  determina la existencia de un incumplimiento, no calcula sanciones ni modifica
  la evaluación o la puntuación.

## Fuera de alcance

- Cambiar criterios legales, reglas de atribución, multas, autoridades, fuentes,
  conclusiones, evidencia o redacción del producto.
- Modificar el contrato de API/persistencia o el ciclo de auditoría.
- Añadir dependencias o estilos nuevos.

## Criterios de aceptación

1. El presentador se importa y prueba sin cargar `PublicScanPortal`.
2. Las pruebas verifican artículo y enlace oficial, autoridad y máximo legal,
   hechos por fase, y la diferencia entre solicitud bloqueada por el auditor y
   atribución corroborada.
3. La prueba de integración del portal conserva las aserciones de incumplimiento
   legal acreditado y demuestra que el componente aparece dentro del informe.
4. El diff no cambia ningún valor de evaluación, estructura de evidencia ni texto
   visible existente.
5. Se ejecutan pruebas del componente y el recorrido integrado que carga y muestra
   el informe con ese hallazgo.
