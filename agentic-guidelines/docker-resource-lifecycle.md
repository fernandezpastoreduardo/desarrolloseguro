# Ciclo de vida seguro de recursos Docker

## Alcance

Estas reglas se aplican a los agentes que inspeccionen o modifiquen Dockerfiles,
Compose, scripts de desarrollo y pruebas, CI/CD, worktrees y recursos Docker del
proyecto. Cubren contenedores, imágenes, redes, volúmenes y cachés. No autorizan
cambios en producción ni en servicios ajenos al proyecto.

## Identificación y diagnóstico

- Antes de cambiar la configuración, localiza cómo se crean, reutilizan y
  eliminan los recursos Docker en los contextos afectados: desarrollo, pruebas,
  CI y producción.
- Si Docker está disponible, empieza con inspecciones de solo lectura y filtra
  por proyecto, etiquetas, nombres deterministas y worktree. No atribuyas al
  proyecto recursos del daemon compartido si no puedes demostrar su procedencia.
- Distingue las causas verificadas de las hipótesis. Las cifras globales de
  Docker Desktop no son evidencia de que un proyecto haya creado esos recursos.
- No inspecciones datos persistidos ni secretos para identificar un recurso;
  utiliza metadatos y configuración, y evita copiar valores sensibles a logs o
  informes.

## Clasificación y política de ciclo de vida

Clasifica los volúmenes y recursos con estado antes de definir su tratamiento:

- **Persistentes críticos:** bases de datos y datos de usuario o aplicación.
  Conserva su identidad y contenido entre reinicios y despliegues. No los borres
  como parte de una parada, actualización o limpieza rutinaria. Los cambios que
  puedan afectar su recuperación requieren un plan de respaldo y una prueba
  aislada de restauración.
- **Persistentes regenerables:** dependencias, cachés y artefactos reutilizables.
  Reutilízalos cuando sea seguro y ventajoso; documenta qué los invalida y
  cómo regenerarlos. No compartas estado mutable entre worktrees si puede
  contaminar ramas, causar carreras o romper compatibilidad.
- **Efímeros:** datos de tests, servicios temporales y recursos limitados a una
  ejecución. Asígnales identificadores deterministas o etiquetas que permitan
  asociarlos inequívocamente a su proyecto, worktree o ejecución, y elimínalos
  al completar o cancelar su ciclo, incluidos los caminos de error.
- **Desconocidos:** recursos sin finalidad o pertenencia verificable. Presérvalos
  hasta poder identificarlos; nunca los incluyas en una limpieza automática.

Usa volúmenes nombrados y deterministas cuando el ciclo de vida requiera
persistencia o reutilización. Evita volúmenes anónimos creados de nuevo en cada
arranque. Mantén arranques y paradas repetidos idempotentes, y conserva el
aislamiento entre proyectos, worktrees, pruebas y producción. No fuerces la
reutilización si compromete el aislamiento o la reproducibilidad.

## Limpieza y límites de seguridad

- Toda limpieza automática debe tener un selector positivo que pruebe que el
  recurso es efímero y pertenece a la ejecución o entorno que se limpia. Ante
  cualquier duda, no lo elimines.
- Los manejadores de salida y fallo deben intentar limpiar únicamente recursos
  efímeros de esa ejecución. La limpieza ha de ser idempotente y no debe ocultar
  el error original si también falla.
- No ejecutes `docker system prune`, `docker volume prune`, eliminaciones
  globales ni `docker compose down --volumes` sobre entornos con datos
  persistentes.
- No borres volúmenes persistentes existentes, recursos de otros proyectos o
  worktrees activos ni cambies la configuración global de Docker Desktop como
  parte de una tarea del proyecto.
- Un inventario de posibles huérfanos puede servir para revisión manual, pero no
  autoriza a eliminarlos. La limpieza histórica queda fuera del ciclo normal de
  cambios del proyecto.
- No inspecciones ni exportes el contenido de bases de datos para probar la
  limpieza. Usa datos sintéticos en recursos aislados creados para la prueba.
- Dobles de `docker` o `df` para pruebas solo en un directorio creado con
  `mktemp` y comprobado como no vacío antes de usarlo. Como root, una variable
  vacía convierte `"$D/bin/docker"` en `/bin/docker` (o `/usr/bin/docker`) y el
  script sobrescribe el binario real. Ocurrió el 24/12/2026 en el equipo de
  trabajo: el binario quedó en 0 bytes.

## Cambios y validación

Antes de corregir una acumulación, documenta la causa observada y el alcance de
los recursos afectados. Prefiere corregir el ciclo de creación/propiedad/limpieza
existente a añadir mecanismos duplicados. Centraliza la gestión solo cuando haya
lógica duplicada que deba mantenerse coherente.

Valida con recursos aislados que puedan eliminarse sin afectar otros entornos:

- arranques y paradas repetidos no crean volúmenes innecesarios;
- las ejecuciones de pruebas limpian sus recursos tanto al pasar como al fallar;
- los datos persistentes sobreviven reinicios y los efímeros quedan aislados;
- worktrees simultáneos no comparten estado mutable inseguro;
- desarrollo, pruebas, CI y producción no interfieren entre sí.

Si una comprobación no puede ejecutarse, registra el motivo y no la declares
superada. Actualiza estas reglas si el cambio introduce una política de recursos
nueva; documenta el procedimiento operativo para personas en `doc/` cuando
cambie el comportamiento real del proyecto.

## Retención automática del deploy

El deploy de Desarrollo Seguro poda releases, tags del proyecto y caché de build al inicio,
con selectores positivos (nombres exactos, releases activa/actual/rollback, contenedores en uso).
La política y sus guardas están en [`desarrollo-seguro/release-and-image-retention.md`](desarrollo-seguro/release-and-image-retention.md).
La caché de build es compartida con otros proyectos del daemon y se documenta como tal allí.
