# Actualización de dependencias de desarrollo con parche de seguridad (2026-12-16)

## Alcance

`pnpm ci:verify audit` bloquea `main` con siete avisos, todos en dependencias de desarrollo o de la cadena
`lighthouse → @sentry/node → glob → minimatch`. Se resuelven con versiones de parche oficiales, sin añadir
dependencias nuevas ni cambiar el comportamiento del producto:

| Paquete | Antes | Después | Aviso |
|---|---|---|---|
| `vite` | 7.3.7 | 7.3.8 | GHSA-p4f5-76q4-ffq7 (crítico) |
| `cross-spawn` | 7.1.0 | 7.1.1 | GHSA-w3gc-668g-rf8f (alto) |
| `minimatch` | 11.0.7 | 11.0.10 | GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75, GHSA-3924-r96c-gp9w |
| `semver` (rama 6) | 6.3.1 | 6.3.2 | GHSA-rfgr-cjwv-66j6 |
| `node-forge` | 1.4.3 | 1.4.4 | GHSA-w73w-hhm4-q25p |

## Criterios de aceptación

- `vite` se declara `^7.3.8` en la web y un override lo fija en 7.3.8 para los consumidores transitivos (vitest).
- Los overrides del workspace fijan `cross-spawn` 7.1.1, `minimatch` 11.0.10, `node-forge` 1.4.4 y solo la rama
  `semver@6` en 6.3.2; las demás versiones de `semver` no cambian.
- `pnpm audit` no informa avisos; `pnpm ci:verify audit` pasa con el registro actual.
- Lint, typecheck, tests, build y gates locales afectados pasan antes del push.
