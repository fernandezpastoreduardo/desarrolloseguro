# Documentación de Desarrollo Seguro

Esta carpeta reúne documentación técnica del proyecto independiente Desarrollo Seguro.

> **Estado de esta documentación:** las páginas describen la Beta 0.1 y se actualizan con cada incremento TDD. El estado y cierre documental de la Beta están en [beta-closure.md](beta-closure.md).

## Guías

- [Desarrollo local](development.md): requisitos, comandos y comprobaciones.
- [Stack](stack.md): versiones y estructura del proyecto.
- [CI](ci-cd.md): verificaciones automatizadas.
- [Credenciales](credentials.md): secretos necesarios para operar el stack propio.
- [Producción](production.md): topología Docker aislada y preparación manual.
- [Verificación](verification.md): alcance y límites de las comprobaciones actuales.
- [Historial público](public-report-history.md): contrato del historial acotado y comparabilidad de informes.
- [Revisión y rectificación de hallazgos](rectificacion-de-hallazgos.md): cómo tramitar una petición de corrección de un informe público, plazos y límites técnicos.
- [Auditoría de URL y rendimiento](auditoria-url-y-rendimiento.md): selección de URL exacta, límites de admisión y métricas móviles/escritorio.
- [Rendimiento en los análisis V2](public-audit-v2-performance.md): qué mide la etapa de rendimiento, perfiles, presupuestos, cálculo de la puntuación, estados «no medido», bandera y lectura en la API.
- [Revisión técnica pública de Grumphya](public-internal-audit-summary.md): estados, vigencia y límites de los 14 criterios privados que aparecen en la ficha.
- [Cierre de Beta](beta-closure.md): estado por etapa, puertas ejecutadas y dependencias operativas.
- [Evaluación de C](beta-stage-c-assessment.md): niveles de validación, criterios satisfechos y bloqueantes.
- [Plan de D](beta-stage-d-plan.md): incrementos de auditoría privada y tareas separadas por repositorio.
- [Evaluación operativa de D](beta-stage-d-assessment.md): primera ejecución privada autorizada y límites de cobertura.
- [Cierre global](beta-global-closure-plan.md): validación integral, certificación definitiva y parada antes del MVP.
- [Evaluación del cierre global](beta-global-closure-assessment.md): evidencia observada, discrepancias y condición de salida.
- [Privacidad observable (Solistos v1)](solistos-privacy.md): metodología, rúbrica, límites de evidencia y uso operativo.
- [Información pública sobre servicios externos](public-policy-transparency.md): alcance, interpretación y límites de la revisión de políticas públicas.
- [Comparación pública de servicios externos](public-service-comparison.md): cómo leer los servicios observados, las declaraciones del sitio, las fuentes de proveedor y los estados de la ficha.
- [Las vistas de análisis y el informe V2](public-audit-v2-report-view.md): solicitar, progreso, informe por bloques e historial, con los estados llanos y cómo leer la evaluación global.
- [Solicitar un análisis V2](public-audit-v2-admission.md): cómo pedir un análisis en `/app/v2/`, estados de la lista, límites y activación.
- [Persistencia del worker V2](public-audit-v2-worker-persistence.md): funciones y permisos con los que el worker reclama y publica informes V2.
- [Consumidor de la cola V2](public-audit-v2-queue-consumer.md): cómo el worker recoge, publica o falla los análisis V2, su bandera y límites.
- [Procesador determinista V2](public-audit-v2-deterministic-processor.md): mediciones de red que producen el informe incompleto de `/app/v2/`, límites y privacidad.
- [Baseline determinista de red](public-audit-deterministic-baseline-v1.md): alcance, estados, cuotas y límites del módulo interno de observaciones DNS/TLS/HTTP/cabeceras.
- [Señal de disponibilidad de captura pública](public-audit-capture-ready-signal-v1.md): correlación entre Worker y coordinador, registro previo al runner y límites de este incremento.
- [Registro temporal del rendezvous de captura pública](public-audit-capture-rendezvous-registry-v1.md): lifecycle en memoria, secuencias bridge, cancelación, expiración y límite de no estar conectado a producción.
- [Configuración del socket bridge de captura pública](public-audit-capture-bridge-configuration-v1.md): variables opcionales, estados de configuración y límite de no estar conectada al listener de producción.
- [Decisiones de consentimiento con Luna](public-audit-capture-bridge-luna-consent-v1.md): momentos de interpretación, validaciones de políticas y límites de la composición en memoria.
- [Calidad](quality-baseline.md): criterios de calidad.
- [Alcance del producto](desarrollo-seguro.md): propósito, estado y límites del prototipo.
- [Sistema visual de páginas públicas](public-site-visual-system.md): estilos, navegación y composición de las páginas estáticas.

Las directrices de implementación están en [`agentic-guidelines/`](../agentic-guidelines/). No se almacenan aquí claves, contraseñas ni datos de usuarios.
