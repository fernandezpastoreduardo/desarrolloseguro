# Configuración de host y ruta por variables de entorno

Estado: especificación aprobada para la tarea T8 de la noche del 2026-12-23 (decisión del desarrollador: variables de entorno).

## Alcance

Ningún script de operación, prueba, fixture ni documentación del repositorio puede contener la IP pública real del VPS, la IP interna de la pasarela Docker ni rutas absolutas del servidor o del equipo de desarrollo. Esos valores se leen de variables de entorno. Las pruebas y los ejemplos usan valores ficticios de documentación (RFC 5737, p. ej. `203.0.113.10`, `203.0.113.0/24`).

Incluye:

- `scripts/`, pruebas (`*.spec.*`, `test-*.mjs`), fixtures, `doc/` y `agentic-guidelines/`.

Excluye:

- La configuración real de despliegue (variables, secretos, `.env`, `/opt/desarrollo-seguro`). No se lee, no se escribe y no se cambia su valor.
- `agentic-guidelines/desarrollo-seguro/handoff-2026-12-23.md` y `textos-a-comprobar-por-el-abogado.md`: los edita otra tarea. Si contienen valores reales, se informa en el cierre de la tarea y no se modifican aquí.
- Las IP públicas de terceros que los laboratorios usan como destino de prueba (p. ej. la sonda de egress), porque no identifican el host.

## Variables

| Variable | Quién la lee | Obligatoria | Formato válido | Valor de ejemplo |
|---|---|---|---|---|
| `DS_HOST_PUBLIC_IPV4` | `scripts/configure-development-security-egress-firewall.sh` | Sí | IPv4 literal de cuatro octetos 0–255 | `203.0.113.10` |
| `AUDIT_ALLOWED_NETWORKS` | `scripts/deploy-development-security-analysis.sh` | Sí | Lista de CIDR de host (`/32` IPv4 o `/128` IPv6), coma separada | `203.0.113.10/32` |

`AUDIT_ALLOWED_NETWORKS` ya es validado en tiempo de ejecución por `scripts/check-internal-audit-config.mjs`; el despliegue solo añade la exigencia de presencia.

Variables ya existentes sin cambios: `DS_WORKTREES_ROOT` (obligatoria) y `DS_MAIN_CHECKOUT` (opcional) en `agentic-guidelines/desarrollo-seguro/tools/ds-prep-worktree.sh`.

## Comportamiento

1. Un valor ausente o vacío **falla antes de cualquier efecto** (sin llamadas a `docker`, `iptables` ni cambios en disco), con salida de error en la forma `development_security_config_missing=<NOMBRE>` y código de salida 2.
2. Un valor presente pero con formato inválido falla con `development_security_config_invalid=<NOMBRE>` y código 2.
3. No existe valor por defecto. Ningún script sustituye en silencio una variable ausente por una IP o un CIDR.
4. Las pruebas de texto que fijaban el literal anterior se actualizan para comprobar la exigencia de la variable.

## Criterios de aceptación

- A1. `configure-development-security-egress-firewall.sh` sin `DS_HOST_PUBLIC_IPV4` (modos `verify`, `apply` y `remove`) sale con código 2 y mensaje `development_security_config_missing=DS_HOST_PUBLIC_IPV4` sin ejecutar `iptables`.
- A2. Con `DS_HOST_PUBLIC_IPV4` inválida (p. ej. `no-es-ip`, `999.1.1.1`) sale con código 2 y `development_security_config_invalid=DS_HOST_PUBLIC_IPV4`.
- A3. Con un valor válido, el script no emite ningún error de configuración de esa variable.
- A4. `deploy-development-security-analysis.sh` sin `AUDIT_ALLOWED_NETWORKS` sale con código 2 y `development_security_config_missing=AUDIT_ALLOWED_NETWORKS` antes de tocar Docker, secretos o permisos de root.
- A5. Las IP reales del VPS y de la pasarela Docker interna no aparecen en scripts, pruebas, fixtures ni documentación del repositorio, salvo en los archivos excluidos del alcance (que se informan en el cierre de la tarea).
- A6. Las pruebas de política (`scripts/test-development-security-egress-policy.mjs`) comprueban que no hay valor por defecto y que la variable es obligatoria.
- A7. Recorrido: con las dos variables definidas con valores ficticios, los scripts pasan la validación de entrada y llegan a la comprobación de herramientas o de Docker del entorno, sin error de configuración.

## Fuera de alcance

- Cambiar la lógica de firewall, de despliegue o de auditoría.
- Validar la IP pública contra la red real.
- Cualquier cambio en `compose.production.yaml` o en secretos.
