# Orquestación de integración PostgreSQL

## Objetivo

Mantener el gate PostgreSQL reproducible en local y CI, respetando las
precondiciones de aprovisionamiento de cada suite en un cluster efímero.

## Secuencia obligatoria

1. Validar `DS_TEST_POSTGRES_ISOLATED=1` y que `DS_TEST_DATABASE_URL` use
   loopback y una base con prefijo `development_security_test_`.
2. Ejecutar `provision-database.postgres.spec.ts` en una invocación aislada.
   La suite crea y elimina sus roles y su base de prueba.
3. Ejecutar `production-provision-database.postgres.spec.ts` en otra
   invocación aislada, también sobre el cluster limpio. Esta suite limpia los
   roles y su base al terminar.
4. Aprovisionar una vez los roles y el esquema runtime de Desarrollo Seguro
   para que las suites siguientes puedan aplicar y validar migraciones.
5. Ejecutar por separado `provider-catalog-store.postgres.spec.ts` y
   `scan-store.postgres.spec.ts`, con los roles runtime disponibles.
6. Ejecutar por separado las integraciones PostgreSQL del Worker sobre el
   mismo cluster efímero preparado.
7. Eliminar el cluster efímero completo; no conservar volúmenes ni datos.

No se deben combinar las suites de aprovisionamiento con catálogo, store o
Worker en una misma invocación Vitest: las primeras eliminan los roles globales
al concluir y las últimas necesitan que sigan creados. La ejecución CI y el
gate local usan la misma secuencia y terminan ante el primer fallo.

## Criterios de aceptación

- `pnpm ci:verify postgres` ejecuta primero los contratos del preflight y
  runner; falla cerrado ante opt-in ausente, host no loopback, parámetros de
  URL alternativos o base fuera del prefijo aislado, antes de iniciar Vitest.
- El runner de Persistencia invoca cada suite en el orden definido y deja los
  roles runtime preparados antes del catálogo y los stores.
- Ningún paso usa una base compartida ni credenciales productivas; las
  contraseñas runtime son sintéticas y viven solo durante el cluster de prueba.
- Se prueban las suites de aprovisionamiento, catálogo, store y Worker contra
  PostgreSQL efímero real. Un test unitario del plan de comandos no sustituye
  esa integración.
- La documentación humana de CI explica la secuencia y la limpieza del
  entorno.
