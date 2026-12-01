# Lote P4 · consumidores del crawler y frontera de build Worker

## Objetivo

Continuar la modularización del Worker tras extraer los contratos del crawler.
Reducir el acoplamiento de `public-policy-https-fetcher` con la fachada del
crawler y evitar que artefactos exclusivos de pruebas formen parte del build de
producción.

## Alcance

1. Hacer que `public-policy-https-fetcher.ts` consuma el contrato neutral de
   transporte de documentos y los módulos propietarios de presupuestos/políticas
   necesarios, sin importar tipos o constantes desde `public-policy-crawler.ts`.
   Mantener reexportaciones de compatibilidad mientras haya consumidores
   demostrables.
2. Separar configuración de compilación de producción y comprobación de tipos
   del Worker. El build de producción no debe emitir especificaciones ni fixtures
   que solo consumen tests. Las pruebas deben seguir ejecutándose desde sus
   fuentes y conservar typecheck suficiente para el código de producción.
3. Auditar el árbol `dist` resultante y los entrypoints reales del Worker para
   confirmar que todos los módulos cargados en producción siguen presentes y que
   no se ha excluido código de runtime.

## Límites

- No cambiar políticas de red, DNS fijado, redirects, límites, clasificación de
  respuestas, errores, orden de adquisición ni evidencias del crawler.
- No borrar suites ni fixtures que sigan aportando cobertura.
- No eliminar reexportaciones públicas sin búsqueda de consumidores en todo el
  repositorio y verificación del contrato de compatibilidad.
- Sin dependencias nuevas, cambios de producto ni cambios en criterios legales.
  El deploy queda fuera de P4 salvo la excepción explícita descrita en los
  criterios de aceptación para este lote.

## Criterios de aceptación

- Tests directos del fetcher y del contrato neutral pasan; pasan también todas
  las suites Worker y el typecheck/lint/build del workspace.
- Comparación de comportamiento del fetcher conserva requests, redirects,
  budgets, fallos y tipos públicos previos.
- Build del Worker produce los entrypoints declarados por `package.json` y
  requeridos por Docker/Compose, sin emitir `*.spec.*` ni fixtures exclusivos
  de tests.
- LAB-01, LAB-04, auditoría de dependencias, gates de imágenes, PostgreSQL,
  SonarQube y Lighthouse requeridos por P4 pasan en el SHA candidato.
- Se ejecutan módulos independientes en paralelo cuando no dependen entre sí y
  el recorrido integrado completo de Worker termina correctamente.
- Se actualizan `doc/` y el plan P4 con evidencia del resultado. Para este lote
  el usuario autorizó explícitamente una excepción: tras completar las
  comprobaciones locales, sincronizar con `main`, obtener CI verde y desplegar
  para validar la versión en producción.

## Resultado de este lote

- El fetcher consume los módulos neutrales de transporte y lookup; se mantienen
  las reexportaciones de compatibilidad que aún usa el repositorio.
- El build Worker separa su configuración de producción y no emite specs ni
  fixtures. `dist` conserva los entrypoints requeridos por los contenedores.
- Comprobaciones locales pasadas: suites de workspace y Worker, calidad,
  PostgreSQL aislado, auditoría de dependencias, Playwright, Lighthouse de
  escritorio/móvil y laboratorios LAB-01/LAB-04.
- SonarQube local analizó 363 archivos fuente con los informes LCOV; la Quality
  Gate terminó en `PASSED`.
