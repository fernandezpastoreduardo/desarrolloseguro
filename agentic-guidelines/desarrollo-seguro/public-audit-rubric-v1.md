# Rúbrica de nota ética pública v1 (T11)

## Alcance

Calcular una nota ética pública, independiente de certificación y de las reglas
de la auditoría privada. No modifica puntuaciones históricas, sellos, certificados
ni programaciones. El cálculo es determinista y no depende de Luna.

## Hechos, repetición y escala

- La unidad de penalización es un grupo de hechos con una referencia estable
  (`factGroupRef`) y evidencia asociada. Hallazgos duplicados del mismo hecho se
  agregan y reciben una sola penalización base, según la consecuencia acreditada
  más grave del grupo.
- La redundancia/escala se evalúa aparte y puede añadir penalización. Para
  seguimiento y distribución, la escala cuenta organizaciones receptoras
  distintas con atribución respaldada por evidencia. Un hostname, endpoint,
  servicio, cookie o IP no demuestra por sí solo una organización ni una venta
  de datos. El contrato de cálculo recibe un ID opaco por organización y una o
  más referencias de evidencia para cada ID; hosts/IPs nunca establecen esa
  identidad.
- El cálculo recibe grupos y referencias tipadas a hallazgos y evidencias
  existentes. No acepta explicación libre de Luna como dato de cálculo. La
  producción de grupos y atribuciones es una integración posterior: antes de
  escribir informes V2 debe seguir
  [`public-audit-fact-grouping-v1.md`](public-audit-fact-grouping-v1.md) y
  validar identidad y conteo antes de publicar la nota.
- Pesos iniciales (versión `public-audit-rubric-v1`): consecuencia leve 3,
  moderada 8, grave 50 y crítica 61 puntos; cada organización receptora distinta
  acreditada después de la primera añade 2 puntos, hasta 30 puntos adicionales
  por grupo. El contrato exige `scaleBasis: tracking_or_data_distribution`
  junto con la lista de organizaciones; así el componente no se aplica a otros
  tipos de hallazgo ni se multiplica por hallazgos duplicados.
- Una incertidumbre o sospecha sin evidencia confirmada no resta puntos. Un
  incumplimiento legal demostrado se trata como mínimo como grave. Todo hallazgo
  grave acreditado limita la nota a 50 y uno crítico a 39, incluso si la
  penalización calculada dejase un valor mayor.
- Una observación esencial incompleta o fallida produce `not_evaluable` con
  causa concreta, nunca una cifra. La certeza se informa separada de gravedad.

## Fórmula

Partir de 100. Por cada grupo acreditado restar una sola vez la penalización de
la consecuencia acreditada más grave, más el componente de escala permitido.
Limitar el resultado inferior a 0 y aplicar después el menor tope por severidad
acreditada. Las entradas deben ser únicas, acotadas y referenciar evidencia del
mismo análisis. Se rechazan grupos y organizaciones duplicados, referencias
ausentes y severidad legal menor que grave.

## Aceptación

1. TDD: mismo hecho repetido con consecuencias distintas recibe solo la base de
   la consecuencia más grave.
2. TDD: una organización receptora produce menos penalización total que veinte
   organizaciones acreditadas en el mismo grupo, con un componente de escala
   acotado.
3. TDD: hechos sin certeza/evidencia no penalizan; una sospecha no puede activar
   un tope grave/crítico.
4. TDD: grupos legales acreditados son al menos graves y se aplican los topes
   50/39; esenciales incompletas no producen valor numérico.
5. TDD: refs desconocidas, datos repetidos o entradas ambiguas se rechazan.
6. La rúbrica es módulo independiente; el productor de grupos de informes V2
   sigue pendiente y debe cumplir
   [`public-audit-fact-grouping-v1.md`](public-audit-fact-grouping-v1.md).
   Conectarlo no altera consumidores privados ni informes históricos.

