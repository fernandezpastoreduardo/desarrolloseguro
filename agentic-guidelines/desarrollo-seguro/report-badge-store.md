# Almacén PostgreSQL de sellos

## Propósito

Separar de `PostgresScanStore` las consultas de emisión, resolución de alias,
verificación y revocación del sello, para aislar y probar este adaptador de
persistencia por separado.

## Alcance y límites

- Crear un adaptador PostgreSQL pequeño que reciba el `Pool` existente y
  encapsule `issueReportBadge`, `resolveCanonicalHostname`,
  `verifyReportBadge` y `revokeReportBadge`.
- `PostgresScanStore` mantiene sus métodos públicos y delega al adaptador.
- Mantener sin cambios SQL, parámetros, filtros, joins, columnas, lista de
  perfiles, alias admitidos, precedencia de estados y valores de retorno.
- No cambiar reglas de autorización, elegibilidad, identidad canónica, tokens,
  hashes, expiración, revocación, certificación, esquema ni migraciones.
- No modificar el contrato público, UI, criterios legales o evaluación del
  informe. No añadir dependencias.

## Aceptación

1. Pruebas unitarias del adaptador verifican cada consulta, parámetros y
   resultados de emisión, alias válido/no válido, todos los estados de
   verificación y revocación.
2. Las pruebas actuales de `PostgresScanStore` y PostgreSQL conservan su
   comportamiento, incluidas identidad de alias y vínculo con la certificación
   activa y el informe vigente.
3. Calidad local, auditoría de dependencias, E2E, Lighthouse, imágenes de
   producción y LAB-04 completo pasan antes de CI.
4. Documentar el límite en `doc/development.md` y registrar la ejecución P4 en
   `stabilization-and-modularization-plan.md`.
5. No desplegar durante P4.
