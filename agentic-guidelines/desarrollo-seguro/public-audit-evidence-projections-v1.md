# Proyecciones y acceso a evidencia pública v1

> **Estado del piloto:** la proyección `original` y sus lectores describen una
> fase futura, no un permiso vigente. En el piloto aplica
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md);
> el informe solo puede conservar evidencia saneada.

## Alcance de T03-C

Definir referencias tipadas para separar tráfico original, evidencia saneada y
proyección pública, con acceso derivado del tipo de proyección. No almacena ni
lee cuerpos, no autentica personas, no cambia retención de informes y no fija
el backend de T08.

## Proyecciones y lectores

| Proyección | Contenido que representa | Lectores admitidos |
| --- | --- | --- |
| `original` | Artefacto de tráfico bruto guardado solo en infraestructura propia | `authorized_staff` |
| `sanitized` | Evidencia reducida/saneada para analizar, sin valores sensibles ni cuerpos brutos | `authorized_staff`, `luna` |
| `public_report` | Hechos, resúmenes y citas revisados para publicación | `authorized_staff`, `public` |

La lista de lectores se deriva del tipo y no se acepta en el payload de la
referencia; así un productor no puede ampliar permisos con un campo arbitrario.
`authorized_staff` es una etiqueta de contrato: T08 debe mapearla a identidad,
roles, ACL y auditoría del backend real, sin reutilizar scopes privados por
inferencia.

## Retención y referencias

- La referencia original usa el UUID del manifiesto T08 y exige captura UTC con
  expiración exacta a 30 días. No contiene bytes ni ruta de almacenamiento.
- Las referencias saneadas y públicas usan UUID distintos del artefacto
  original. Este contrato no prescribe retener una copia saneada; Luna recibe
  solo una proyección por el canal restringido de T10.
- La proyección `public_report` no incluye el UUID del original ni permite
  resolverlo. Su ciclo de vida sigue el historial de informes, separado del
  borrado de originales a 30 días.
- Las referencias no transportan URL, texto de página, query, cookie, storage,
  credenciales, payload ni nombre de archivo.

## Validación y aceptación

1. El parser valida versión, UUID, proyección, fecha canónica y regla de
   expiración; rechaza campos desconocidos, bytes y rutas.
2. Pruebas demuestran la matriz de lectores exacta para original, saneada y
   pública, sin permitir override desde los datos de entrada.
3. La prueba de retención rechaza al original con expiración distinta de
   `capturedAt + 30 días`; saneada y pública no aceptan un vencimiento inventado
   por este contrato.
4. No se conectan estas referencias a Luna, APIs, informes o storage antes de
   completar sus tareas de integración. El acceso físico al bruto requiere la
   barrera de T08, ahora especificada en
   [`public-audit-evidence-custody-v1.md`](public-audit-evidence-custody-v1.md).
   El catálogo concreto de artefactos debe enumerarse en la implementación
   antes de aceptar originales.

## Resultado de T03-C

El parser y la matriz de lectores están en
`apps/desarrollo-seguro/core/src/public-audit-evidence-projections-v1.ts`. El
test rojo inicial falló porque el módulo aún no existía; el verde dirigido
terminó con 5/5 pruebas. Después pasaron Core completo (48 archivos/695
pruebas), además de typecheck y lint. También pasó el build del workspace y
SonarQube Community local con Quality Gate `PASSED`. No se añadieron
dependencias. Este incremento define contratos; no integra almacenamiento,
autenticación ni lectores reales.
