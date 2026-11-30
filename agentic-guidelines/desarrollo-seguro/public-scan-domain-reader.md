# Contrato P4: lector de estado público del dominio

## Propósito

Separar la consulta PostgreSQL y la conversión de filas del estado público de un
dominio. El corte facilita probar la lectura de informes, trabajos y fallos sin
mezclarla con la resolución de alias, que se especifica por separado en
[`public-scan-domain-resolution.md`](public-scan-domain-resolution.md).

Esta es una refactorización interna. No cambia contratos HTTP, informes, criterios,
estados, puntuaciones, vigencia, admisión ni política de dominios.

## Módulo y contrato

- Crear `persistence/src/public-scan-domain-reader.ts` con
  `PostgresPublicScanDomainReader`.
- Su constructor recibe el `Pool` y, por inyección, el mapeador de fila de informe
  público existente. El módulo no importa la fachada para obtener ese mapeador.
- `read(hostname, targetPath, targetUrl)` devuelve
  `Promise<PublicDomainSnapshot | null>` y solo ejecuta la consulta de un hostname.
- `PostgresScanStore.readPublicDomainSnapshot(hostname, targetUrl?, resolveAlias?)`
  conserva su firma pública y delega la resolución a
  `PublicScanDomainResolver`, que a su vez usa el nuevo módulo para leer cada
  snapshot base.
- El lector no resuelve alias ni contiene reglas por cliente.

## Comportamiento que debe conservarse

- Mismos parámetros SQL, orden y semántica: hostname, ruta de scope y URL
  normalizada. Sin URL, se usa el perfil configurado del dominio; con URL, se usa
  `domain-v5` y se exige el scope exacto de ruta/query.
- Se conserva la selección del job activo más antiguo y su progreso; en una
  consulta exacta solo se selecciona el job de esa URL.
- Los fallos terminales solo aparecen en la lectura de dominio sin URL y mantienen
  el filtro histórico de perfil/trigger.
- El informe más reciente conserva todos los joins laterales de comprobaciones,
  Privacidad, transparencia, catálogo, acceso a política, cookies legales y resumen
  interno. El informe se convierte con el mapeador ya existente.
- Se mantienen estados, fechas, diagnósticos saneados, `optedOut`, `lastFailure` y
  nullabilidad. Una fila ausente devuelve `null`; los datos persistidos inválidos
  siguen generando el error de fila existente.
- La resolución de alias conserva vigencia, códigos 301/308 y hostname solicitado
  exactamente como antes.
- No ampliar permisos, migraciones, datos almacenados, logging ni límites SSRF.

## Pruebas

1. Pruebas unitarias independientes del lector: fila ausente; perfil sin URL;
   perfil `domain-v5` con ruta/query; orden exacto de parámetros; job activo y
   progreso; informe completo y uso del mapeador inyectado; fallo seguro; rechazo
   de datos inválidos; propagación del error SQL.
2. Pruebas de fachada: normalización y rechazo de URLs continúan iguales; las
   lecturas sin alias devuelven el snapshot base; una redirección válida realiza la
   segunda lectura y preserva el hostname solicitado; alias expirado o datos
   canónicos ausentes conservan el comportamiento actual.
3. PostgreSQL real: mantener y ampliar los casos de `scan-store.postgres.spec.ts`
   para perfiles, scope, `opted_out_at`, trabajos y resumen interno. Ejecutar las
   lecturas con el rol `ds_api`; no sustituirlas por mocks.
4. Recorrido integrado LAB-04: solicitud con hostname sintético nuevo, persistencia,
   consulta de estado y render del informe terminal en navegador; comprobar que las
   respuestas del store y del portal no cambian. El resumen interno no se transforma
   ni se usa para alterar los resultados públicos.

## Gates

- Ejecutar primero pruebas del lector y de la fachada, suite de persistencia y
  PostgreSQL real.
- Ejecutar después LAB-04 y todos los gates locales vigentes, incluidos análisis
  estático, Sonar, auditoría de dependencias y Lighthouse de laboratorio.
- Solo con todos los gates locales verdes se hace push y se monitorizan CI de rama
  e integración en `main`.
- Como corte P4, no desplegar.
