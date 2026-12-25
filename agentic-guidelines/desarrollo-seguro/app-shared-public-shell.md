# Navegación y pie públicos compartidos en `/app/`

## Alcance

Hacer que `/app/` y `/app/V2/` utilicen la misma cabecera y pie que las páginas
públicas estáticas de Desarrollo Seguro. Implementar una sola cabecera y un solo
pie React reutilizables para ambas vistas. Esta especificación solo cubre la
navegación global, la identidad visual de cabecera y pie, el selector de tema y
el menú móvil; no rediseña el contenido del analizador ni de los informes V2.

## Requisitos

- La marca, tipografía, colores, altura, alineación y estados de cabecera y pie
  deben seguir el patrón de la home estática.
- La navegación incluye Inicio, Qué hacemos, Para personas, Para empresas y
  Actualidad, con los mismos destinos de la home.
- La cabecera incluye el selector claro/oscuro y la acción «Analizar una web»
  que lleva a `/app/`.
- En viewport móvil, enlaces y acción se sustituyen por el mismo menú modal
  accesible: apertura, cierre, foco visible y control del tema.
- Ninguna página con la cabecera (compartida de `/app/` o estática) desborda en
  horizontal a 320 px. Por debajo de 390 px, si marca y botón de menú no caben,
  el nombre pasa a dos líneas; el isotipo y el botón conservan su tamaño.
- El pie muestra la marca, los cinco enlaces de navegación, «Analizar una web»,
  Política de privacidad y el aviso de copyright como en la home.
- `/app/` y `/app/V2/` importan los mismos componentes y estilos compartidos;
  ninguna ruta mantiene una copia independiente de la cabecera o el pie.
- Mantener enlaces locales y assets del proyecto. No añadir dependencias,
  solicitudes externas, analítica o cookies nuevas.
- Conservar la función existente del selector de tema dentro de cada vista y
  permitir que `/app/V2/` también lo accione de forma accesible.

## Aceptación y pruebas

1. Los tests de componente fijan el conjunto y destino de enlaces compartidos y
   comprueban cabecera, pie y menú móvil.
2. Los tests de `/app/` y `/app/V2/` verifican que ambas vistas renderizan los
   mismos enlaces de navegación y pie, incluido el destino de análisis y la
   política legal.
3. Las pruebas de navegador cubren los enlaces y la apertura/cierre del menú
   móvil sin producir solicitudes de análisis por navegar entre secciones.
4. Los gates locales del portal y el gate Lighthouse de escritorio y móvil
   cumplen los umbrales vigentes de `AGENTS.md` antes de CI.
5. No se modifican el contrato de análisis, los informes, las solicitudes API,
   el mecanismo de entrada a auditorías ni los servicios de otros dominios.
