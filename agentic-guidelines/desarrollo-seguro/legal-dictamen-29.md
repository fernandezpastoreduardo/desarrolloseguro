# Dictamen 29 del abogado (2026-12-24)

Dictamen recibido 2026-12-24. Decidido por el abogado, sustituye a decisiones previas (norma 32 de `AGENTS.md`). Copia fiel de los literales y reglas, conservada como documentación para agentes. Relacionado: `legal-dictamen-26-27-28.md`, `textos-a-comprobar-por-el-abogado.md`, `public-audit-v2-failure-categories.md`.

Consulta 30 pendiente: ver la sección E-30 al final.

## A. Literales de fallo (aplicados)

Frase común, acompaña solo a las categorías que impiden concluir y que no sean `internal_failure`:
«El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.»

- `internal_failure` (SIN frase común): «La observación no pudo completarse por un problema técnico de DesarrolloSeguro. Esta comprobación no se ha podido evaluar.» No decir «este dominio» si otras comprobaciones sí se completaron.
- `timeout_probe` y `timeout_model`: «No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta.» + frase común.
- `network_error` (no DNS): «No se pudo establecer la conexión con el servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red.» + frase común.
- `unprocessable_format`: «La respuesta del sitio tenía un formato que no se pudo procesar en esta observación.» + frase común.
- `reproducible_block` (con evidencia): «El acceso fue rechazado de forma reproducible durante la observación.» + frase común.

## B. Nota parcial (pendiente de implementación, no aplicado en esta tarea)

Cuatro criterios de nota parcial confirmados. Siempre provisional con cobertura y completitud. Fuera de rankings incluso al 100 %.

## C. Explicativos de partes (textos aprobados; consulta 30 pendiente)

- Intro: «Resultado de las partes que se han medido en este informe. Las demás partes no se calculan por separado en esta versión de la evaluación.»
- Explicativo: «Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe y no modifica la evaluación global.»
- «No aplica a este sitio o servicio.» Solo si la dimensión no corresponde.
- «No se pudo completar la medición de esta parte en este informe.» («No evaluada»; contribuye a provisionalidad si afecta a una dimensión de la nota).

## D. Dominios reservados

«Dominio no válido para una auditoría pública: no se admiten nombres de host ni sufijos reservados, como «localhost» o «.test».»
Validar como mínimo `localhost`, `.localhost`, `.test`, `.invalid` y `.example`. No es un error del sitio.

## E. Logs y conservación

E.1 Redacción del nodo: RECHAZADA.

E.2 Redacción aprobada:
«…Los registros rotados, los ficheros activos y los registros del sistema se eliminan o anonimizan, como regla general, dentro de los 30 días. La rotación de los ficheros activos se fuerza con una periodicidad que impide superar ese plazo, también en servicios con poco tráfico. Todo ello sin perjuicio de una conservación más larga cuando exista una incidencia, reclamación, investigación o deber legal documentado.»

E.3 Condiciones para usar E.2:
- rotación forzada de los ficheros activos;
- límite real de 30 días;
- journald conocido y gestionado;
- exclusión de logs de terceros no controlados;
- eliminación o anonimización verificable.

Si no se garantizan las condiciones de E.3, se usa la fórmula abierta provisional:
«Los registros técnicos se conservan durante los plazos definidos en la configuración de cada componente y se revisan para limitar…»

P3 no se despliega hasta cumplir E.3.

## E-30. Consulta pendiente (no resuelta)

Tarea G (nodo / 96ad0fbc). El explicativo aprobado de C («una parte sin cifra no se ha medido… y no modifica la evaluación global») choca con el comportamiento actual: una «No evaluada» deja el informe provisional y la media se reparte entre las medidas. No encaja con «No aplica» y convive con el texto previo «Lo que no se pudo medir no suma ni resta». Con rendimiento y V3 encendidos, todo informe nuevo sin las dos mediciones de rendimiento sale «Provisional».

Se pregunta al abogado el literal definitivo. Mientras tanto se aplican los literales aprobados de C.
