# Contrato P4: resolución del estado público de dominios y alias

## Propósito

Separar de `PostgresScanStore` la composición entre la lectura pública base y la
resolución de un alias canónico. Es una extracción interna del comportamiento
existente; no decide qué dominios pertenecen a clientes ni altera la política de
alias, que se configurará como parte de P5.

## Módulo y contrato

- Crear `persistence/src/public-scan-domain-resolution.ts` con
  `PublicScanDomainResolver`.
- Inyectar una función de lectura base
  `(hostname, targetPath, normalizedTargetUrl) => Promise<PublicDomainSnapshot | null>`.
- El módulo no conoce `Pool`, no ejecuta SQL ni consulta sellos.
- `PostgresScanStore.readPublicDomainSnapshot(hostname, targetUrl?, resolveAlias?)`
  conserva su firma, inyecta el lector PostgreSQL y delega la resolución.
- El resolver conserva la validación URL/hostname y toda la secuencia de
  lecturas. No añade reglas para clientes, ciclos, redirecciones o vigencia.

## Comportamiento que debe conservarse

- Parsear `targetUrl` con `parseScanTargetUrl`; rechazar si el hostname no
  coincide con el solicitado.
- Leer primero el snapshot base con la ruta y URL normalizadas.
- Devolver `null` si no hay snapshot.
- No resolver alias si `resolveAlias` es falso, si se proporcionó `targetUrl` o
  si no hay informe.
- Reconocer únicamente evidencia vigente del control `DS-HTTP-01`, método GET,
  códigos de redirección 301/308 y las coincidencias de host que ya exige la
  función existente.
- Leer el destino canónico con la misma lógica; al encontrarlo, devolver sus
  datos bajo el hostname solicitado y adjuntar `hostnameResolution`.
- La lectura del destino vuelve a usar el mismo resolver; conservar la resolución
  recursiva histórica para cadenas de alias, incluida la selección exterior de
  `hostnameResolution`. No incorporar detección de ciclos en esta extracción.
- Si falta el destino, devolver el snapshot solicitado con `lastReport: null` y
  la evidencia `hostnameResolution` existente.
- Preservar exactamente errores, fechas, evidencia y resultados históricos.

## Pruebas y gates

- Añadir pruebas unitarias aisladas del resolver para lectura simple, ausencia de
  snapshot, URL inválida/no coincidente, bypass por URL y por flag, informe
  ausente, alias 301/308 válido, vigencia, códigos no admitidos, evidencia
  incoherente, destino ausente, hostname solicitado y propagación de error.
- Mantener sin cambios semánticos las pruebas PostgreSQL existentes de alias
  sintético y Grumphya; ejecutarlas con PostgreSQL real.
- Probar la resolución de una cadena y comprobar que cada salto usa el lector
  base y que la evidencia exterior conserva el resultado histórico.
- Validar el recorrido integrado de consulta pública hasta informe visible en
  LAB-04 y todos los gates locales vigentes antes de CI.
- P4 no autoriza deploy.
