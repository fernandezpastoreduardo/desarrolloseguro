# Presentador de transparencia de procesadores

## Objetivo

Extraer `ProcessorTransparencySection` y su agrupador de proveedores del portal a
un módulo independiente, sin mezclar la presentación con adquisición, catálogo o
evaluación jurídica.

## Alcance

- Recibir la evaluación de transparencia ya producida, su comparación de servicios,
  los dominios observados y la versión del catálogo.
- Mantener la agrupación y normalización de proveedores y productos, sus
  declaraciones, propósitos y enlaces de política.
- Conservar las comparaciones y fuentes del proveedor dentro del bloque incrustado,
  así como dominios observados sin atribución.
- Mantener encabezados, textos, orden, comportamiento de disclosures, clases,
  enlaces y regla actual del nombre del responsable.

## Fuera de alcance

- Cambiar el inventario, la evaluación, la clasificación del proveedor, el catálogo,
  las conclusiones o la puntuación.
- Modificar declaraciones, textos, enlaces, estilos, el contrato del informe,
  persistencia o dependencias.
- Sustituir el nombre de cliente por una nueva arquitectura de enrolamiento.

## Criterios de aceptación

1. El módulo se renderiza y se prueba sin montar `PublicScanPortal`.
2. Las pruebas cubren inventario vacío, proveedor activo sin declaración, enlace a
   política, agrupación de productos/proveedores, comparación incrustada y dominios
   observados sin atribución.
3. El portal integrado conserva visibilidad condicional, propietario mostrado y
   relación con la comparación general.
4. Las filas de varios productos bajo un proveedor conservan claves React únicas.
5. El diff preserva evidencia, significado, textos visibles, clases y estructura
   interactiva existentes.
6. Se ejecutan las puertas locales aplicables antes de CI; no se despliega durante
   este corte de estabilización.
