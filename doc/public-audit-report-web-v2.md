# Lectura del informe público de auditoría V1/V2

## Estado de disponibilidad

La aplicación Web puede leer informes históricos V1 y DTO públicos V2. El
perfil de ambos sigue siendo `public-audit-v1`; la versión del formato se
identifica mediante `policyVersion`. La vista V1 histórica usa el mismo patrón
visual accesible que V2 y conserva el significado de sus datos.

**El Worker todavía no genera informes V2 en producción.** La captura V2 de
navegación y la composición del processor público aún deben conectarse al
pipeline productivo. Por tanto, tener un parser y una pantalla que entienden
V2 no significa que una auditoría nueva vaya a producir ese formato. Hasta que
se complete el corte del Worker, la producción sigue con el productor vigente;
no se debe presentar una fixture de pruebas como un informe V2 real.

## Abrir un informe

La vista dedicada del portal usa `?audit-report=<reportId>`. El parámetro
`?report=<reportId>` sigue reservado a informes legacy y no se convierte al
nuevo formato. Si `audit-report` está presente pero el identificador es
inválido, la vista muestra un error seguro y no intenta cargar el informe
legacy.

El navegador consulta el informe por su identificador en:

```text
GET /api/desarrollo-seguro/v1/public-audit/reports/:reportId
```

La petición no envía credenciales y usa `cache: no-store`. El hostname se toma
del informe validado, no de la URL del navegador. Si se abre desde una fila del
historial, `audit-host` puede acompañar el enlace como contexto esperado: sirve
solo para cotejar que el hostname del informe coincida con el de esa fila. No
decide qué dominio consultar ni qué dominio mostrar.

Antes de parsear JSON, el navegador limita el cuerpo recibido a 16 MiB para un
informe y 64 KiB para el historial. Cuenta los bytes del stream ya decodificado,
sin depender de `Content-Length`, y cancela la lectura si se excede el máximo.
Un cuerpo exactamente en el límite es válido; si excede el límite, contiene
UTF-8/JSON inválido o no se puede leer, la interfaz muestra un error seguro y
no presenta el contenido de respuesta.

La lista del historial se lee en:

```text
GET /api/desarrollo-seguro/v1/public-audit/domains/:hostname/history
```

El historial devuelve como máximo 12 entradas, ordenadas de más reciente a más
antigua. Su resumen no incluye `policyVersion`: ambos formatos comparten el
perfil `public-audit-v1`. Una nota nula se muestra como «sin nota publicada en
el resumen»; no se interpreta por sí sola como una causa concreta. Al abrir la
entrada, la respuesta completa determina qué estado y explicación mostrar.
El informe validado aparece sin esperar esta consulta opcional. Si el historial
tarda o falla, el informe y su nota siguen disponibles; la lista se añade
cuando llega una respuesta válida.

## Qué explica la página

El informe presenta el dominio observado, estado, fechas y un resumen humano.
Cuando el destino final no se puede determinar, lo dice explícitamente; no lo
sustituye por el hostname inicial como si fuera el destino.

Las secciones del informe incluyen:

- **Nota y consecuencia:** una cifra solo aparece cuando el score está
  evaluable y la cobertura esencial está completa. Si no se puede fundamentar,
  no se muestra cero, un gráfico vacío ni una nota anterior; se explican la
  etapa, la causa disponible y los límites. Los hechos graves acreditados
  limitan el resultado a 50/100 y los críticos a 39/100. La nota expresa una
  evaluación ética, no una certificación ni un sello.
- **Cronología y navegaciones:** etapas, redirecciones y navegaciones de
  documento observadas. Se muestran hostnames, esquemas y estados disponibles,
  sin rutas, parámetros de consulta, fragmentos ni credenciales.
- **Consentimiento:** fases antes de elegir, rechazo, aceptación y retirada.
  Se separa el estado del mecanismo de consentimiento del tráfico y el
  almacenamiento observados. Una fase sin datos no equivale a «sin
  seguimiento».
- **Datos y destinatarios:** flujos por fase y categoría, host receptor y
  certeza. Empresa, servicio o jurisdicción se muestran solo si están
  respaldados por atribuciones y fuentes; una IP o hostname por sí solos no
  identifican a una empresa.
- **Hallazgos y consecuencias:** la gravedad se separa de la certeza. Las
  sospechas no se presentan como hechos acreditados. Los incumplimientos
  legales acreditados se nombran como tales y se enlazan con las fuentes
  disponibles.
- **Mediciones, fuentes, cobertura y límites:** resumen de observaciones DNS,
  TLS, HTTP y cabeceras, procedencia de las afirmaciones y lo que no se pudo
  observar.

La interfaz muestra solo campos públicos allowlisted y copy local. No publica
payloads, valores de cookies o formularios, tokens, cabeceras completas, URLs
completas, cuerpos de respuesta, IPs, frames WebSocket, `run`, `captureFacts`
ni tráfico bruto. El API revalida el agregado completo y sus relaciones
causales antes de devolver el DTO; el parser de navegador valida el contrato
público y sus relaciones verificables sin fingir que dispone de los sidecars
internos.

## Errores y accesibilidad

Un identificador inválido, una versión desconocida, una respuesta no válida o
un error HTTP produce un mensaje local seguro y un enlace de regreso. La
interfaz no muestra el cuerpo de error del servidor ni vuelve silenciosamente
al informe legacy.

La página usa encabezados y secciones semánticos, navegación por secciones,
salto al contenido, foco visible y estados que no dependen solo del color. En
móvil, escritorio y zoom, las secciones se reordenan para conservar la lectura
sin desbordar horizontalmente la página. Los estilos se mantienen en SCSS y no
se cargan recursos de terceros.

## Verificación de desarrollo

El cliente y la presentación se cubren con pruebas Core de contrato para el
parser V2, pruebas Web para despacho V1/V2 e historial y una prueba de
integración del parámetro `audit-report`, incluido el no-fallback desde
`report`. La suite Web también comprueba la presentación de score no evaluable,
topes de gravedad, destino desconocido, mediciones y navegación.

La generación de un informe V2 de producción requiere completar primero la
integración y el corte del Worker; la vista por sí sola no acredita ese flujo.
