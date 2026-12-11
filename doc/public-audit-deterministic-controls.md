# Comprobaciones deterministas de la auditoría pública

La revisión de T05 separa 13 IDs usados por perfiles públicos anteriores en
hechos de infraestructura, mediciones de privacidad/política y rendimiento.
Los resultados de DNS, TLS, HTTP y cabeceras los produce código determinista;
Luna no decide sus valores. DNS devuelve clase y cantidades A/AAAA sin exponer
la IP como identidad. TLS distingue certificado/hostname del resultado de
pruebas de protocolo. HTTP registra estado y redirecciones dentro del scope que
existe hoy. Las cabeceras se derivan de la respuesta observada. Las listas
derivadas de hostname y de campos ausentes se ordenan con un locale fijo para
producir el mismo informe cuando cambia el orden de entrada o el locale del
host. Las secuencias numéricas y el orden contractual de fases y controles
conservan su criterio explícito.

Los controles `DS-PRIV-01`–`DS-PRIV-03`, `DS-QUAL-01` y los scores históricos
siguen siendo legibles para sus informes anteriores, pero sus conteos o
penalizaciones no se copian al nuevo modelo. `DS-PRIV-04` sirve para descubrir
y recuperar documentos de política, pero su texto no demuestra por sí solo un
tratamiento real ni un incumplimiento legal. `DS-PRIV-05` no representa todavía
las cuatro fases de consentimiento; `DS-PRIV-06` no identifica por sí mismo a
una empresa o finalidad; `DS-QUAL-02` aporta mediciones mobile/desktop, no una
nota ética. La rúbrica nueva se especifica en T11.

Verificación local de T05: Core, cuatro suites dirigidas a contratos de
observación/evidencia, 47/47; Worker, 14 suites dirigidas a DNS, egress pinning,
TLS, HTTP, navegador, consentimiento, crawler de política y métricas, 185/185.
Las suites usan resolvers, listeners y documentos fixture, no dominios de
terceros. La ejecución Docker del sandbox no resolvió DNS público y se registra
como límite, no como éxito de conectividad. T06, T07, T09 y T14 ejecutarán
pruebas de integración adicionales cuando cada dato pase al nuevo contrato.

El inventario detallado, los límites exactos por control y sus decisiones de
reutilización están en
[`public-audit-deterministic-controls-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-deterministic-controls-v1.md).
