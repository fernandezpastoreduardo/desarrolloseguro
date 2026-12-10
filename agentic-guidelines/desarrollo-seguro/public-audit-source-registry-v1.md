# Registro de fuentes públicas v1

## Alcance de T09-A

Definir un registro de metadatos de fuentes aprobadas para la auditoría pública
y un resolver que compruebe que cada `{sourceRef, version}` de una ejecución
apunta a una entrada registrada. No descarga URLs, no almacena páginas,
extractos ni payloads, no interpreta autoridad jurídica y no modifica las
referencias de `public-audit-run-v1`; la orquestación productor-consumidor
queda para T12.

## Registro

Cada entrada declara referencia estable y versión inmutable, clase de fuente,
emisor, título, URL HTTPS pública, jurisdicción, idioma, revisión documental,
licencia, instante de recuperación e instante de revisión humana. Las clases
son `legal_primary`, `regulator_guidance`, `technical_standard`,
`official_vendor_documentation`, `audited_entity_document`, `independent_research`
y `auditor_measurement`. La clase solo describe procedencia: no certifica que
una fuente sea cierta ni que aplique al dominio auditado.

`jurisdiction` admite `EU`, `GLOBAL`, `UNKNOWN` o un código ISO 3166-1 alpha-2;
no se deriva de la IP, proveedor de red ni hostname observado. El registro no
contiene cuerpo, extracto, cookie, respuesta ni texto libre del sitio auditado.
Las URLs no admiten credenciales, query strings, fragmentos ni puertos no
estándar; una URL registrada por sí sola no autoriza una descarga. La
recuperación de fuentes usará después herramientas restringidas y reglas
SSRF/egress independientes.

## Resolver

El resolver acepta solo refs y versiones exactas que existan en el snapshot del
registro; rechaza pares duplicados y referencias huérfanas. Un snapshot puede
conservar varias revisiones inmutables de una misma fuente, aunque una ejecución
no puede declarar dos versiones de la misma `sourceRef`. No resuelve una versión
antigua contra el registro actual por aproximación.

## Aceptación

1. TDD: entradas válidas de clase legal, regulatoria y técnica; preserva versión
   y fechas exactas.
2. Rechaza referencias/versiones duplicadas, huérfanas, URL no HTTPS o con
   credenciales/fragmentos, códigos de jurisdicción o idiomas inválidos,
   fechas no canónicas, clases desconocidas, propiedades extra, extractos y
   cuerpos.
3. El resolver devuelve todas las refs en su orden original y falla ante
   cualquier fuente ausente o versión distinta.
4. No añade dependencias ni conecta el registro a fetch, Luna, API, persistencia
   o evidencia de dominio.
5. Suite Core, typecheck, lint, build y SonarQube local pasan.

## Resultado de T09-A

La prueba se ejecutó primero y falló por ausencia del módulo. La suite
dirigida finalizó con 5/5; cubre resolución exacta de varias revisiones
históricas, referencias huérfanas/duplicadas, URLs inseguras, campos no
permitidos y texto de control. `pnpm quality:check` pasó en los cinco paquetes
(lint, typecheck, suites por paquete y build del workspace), y
`pnpm quality:sonar` completó cobertura con SonarQube Community local en
`QUALITY GATE STATUS: PASSED`. No se añadieron dependencias.

Este resultado solo prueba el contrato del registro y resolver. Los catálogos
actuales no se migraron, no se verificó aquí la vigencia de cada fuente, y el
resolver aún no está integrado con producción ni con informes históricos.
