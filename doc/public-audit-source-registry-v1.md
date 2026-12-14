# Registro de fuentes públicas v1

La auditoría pública puede referenciar fuentes mediante un identificador y una
versión exacta. Cada entrada conserva emisor, título, clase, URL segura,
jurisdicción, idioma, revisión, licencia y fechas de consulta y revisión.
La clase describe la procedencia; no prueba por sí sola que la fuente sea
correcta o aplicable.

El contrato rechaza referencias huérfanas, datos de página o extractos, URLs
inseguras y versiones no exactas. No descarga ni persiste documentos. Los
catálogos existentes se revisarán antes de migrarlos; la integración con Luna,
API, persistencia y el informe queda pendiente.

El alcance y aceptación del incremento están en
[`public-audit-source-registry-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-source-registry-v1.md).

La implementación pasó la suite de workspace, typecheck, lint, build y la puerta
local de SonarQube Community. El catálogo está definido, pero aún no se ha
poblado con fuentes revisadas ni conectado a la generación de informes.
