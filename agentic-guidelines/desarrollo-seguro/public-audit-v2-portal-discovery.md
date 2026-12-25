# Entrada desde el portal actual a informes V2

> **Retirada (decisión del usuario, 24/12/2026: no hay historial).** La web V2 no tiene vista de historial ni enlaces a ella: las direcciones antiguas (`?audit-host=`, `?view=history`) abren «Solicitar análisis» con el dominio ya escrito, sin enviarlo; el informe ofrece «Analizar otra web» y «Volver a analizar esta». La API de historial se conserva sin uso visible. Sustituye a lo que este documento diga sobre la vista.

## Alcance

Añadir al portal público existente `/app/` un enlace visible y accesible a la
consulta de historial V2 en `/app/v2/`. Este enlace solo abre la vista de
consulta: no solicita análisis, no envía el dominio actual y no modifica el
flujo legacy de consulta/inicio de revisión.

## Comportamiento

- El portal muestra un enlace con una etiqueta clara, por ejemplo «Consultar
  informes V2 publicados».
- El destino es el path local `/app/v2/`, sin parámetros ni fragmentos.
- El texto asociado aclara que esta ruta solo consulta informes publicados y
  no inicia una auditoría.
- El enlace es un `<a>` semántico, operable por teclado y visible en layouts
  responsive, con foco perceptible.
- `/app/v2/` conserva su enlace de vuelta al portal actual.
- No se cambia el formulario existente, sus textos ni las solicitudes que
  inicia; tampoco se habilita el runtime ni la admisión de análisis V2.

## Aceptación y pruebas

1. La prueba de navegador de `/app/` encuentra el enlace, valida el destino y
   comprueba que la explicación de solo consulta está visible.
2. Al abrir el enlace se renderiza el encabezado de historial V2.
3. La navegación a `/app/` por sí sola no produce solicitudes de API de
   auditoría.
4. Lighthouse local sigue cumpliendo los umbrales de AGENTS.md en escritorio y
   móvil; la prueba no incorpora telemetría ni dependencias.
5. Las comprobaciones de portal y análisis V2 existentes siguen pasando.

## Fuera de alcance

- Iniciar auditorías V2, mostrar informes legacy como V2 o crear datos de
  demostración.
- Cambiar la navegación global del sitio, el formulario legacy, certificación,
  sello, scheduler o auditoría privada.
