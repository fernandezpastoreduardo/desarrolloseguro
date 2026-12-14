# Semilla de fuentes públicas de auditoría v2

## Alcance de T09-D

Extender la instantánea de fuentes públicas con la Ley 34/2002 (LSSI) en su
texto consolidado del BOE y la guía de cookies de mayo de 2024 publicada por la
AEPD. Mantener intacta la instantánea v1 para que sus referencias sigan siendo
reproducibles. Este incremento añade metadatos de fuentes, no almacena ni
descarga documentos ni dicta reglas jurídicas.

## Fuentes añadidas

| Ref. | Clase | Emisor y jurisdicción | Revisión publicada | Licencia |
| --- | --- | --- | --- | --- |
| `es-lssi` | `legal_primary` | BOE, ES | Texto consolidado; última actualización publicada el 23-01-2025. El propio BOE advierte que la consolidación es informativa y no tiene valor jurídico oficial. | `not-stated-by-publisher` |
| `aepd-cookie-guide-may-2024` | `regulator_guidance` | AEPD, ES | Guía sobre el uso de las cookies, actualizada en mayo de 2024. | `not-stated-by-publisher` |

La referencia de LSSI apunta a su permalink ELI consolidado; la referencia de
AEPD apunta al PDF oficial. Se registra la licencia como no declarada, sin
copiar contenido ni implicar una autorización de republicación.

## Aceptación y límites

1. La instantánea v2 pasa el parser de registro y contiene exactamente las
   tres fuentes v1 más estas dos entradas, con refs/versiones únicas.
2. Pruebas comprueban URL canónica HTTPS, emisor, jurisdicción, idioma, revisión
   y timestamps verificados; rechazan metadatos incompletos/duplicados.
3. La v1 permanece inmutable y no se cambia ningún informe o ejecución
   histórica.
4. No se descargan documentos, añaden dependencias, alteran reglas de
   certificación ni conectan fuentes a Luna, persistencia o API.
5. Suite Core, typecheck, lint y build pasan; los metadatos y límites se
   documentan en `doc/`.

## Límites operativos observados

La ruta existente `createPublicPolicyHttpsFetcher` solo acepta documentos
HTML, fija DNS público y rechaza redirecciones entre hosts. No analiza PDF; por
ello la guía AEPD queda catalogada pero no es recuperable por esa ruta hasta
que una tarea posterior añada un extractor seguro o una representación HTML
oficial equivalente. La resolución de accesibilidad y extracción corresponde
a esa tarea de lector, no a la semilla.
