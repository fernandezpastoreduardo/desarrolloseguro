# Dictamen 34 (abogado, consulta del 24/12/2026) - texto literal

A. Conservación de datos y registros
  
  A1. Informes publicados y purga de 90 días
  No se aprueba conservar indefinidamente un informe con evidencia personal solo porque siga publicado.
  Se aprueba un régimen separado:
  * informe público: mientras esté publicado, con un plazo máximo definido por DesarrolloSeguro;
  * evidencia técnica detallada: 90 días;
  * después de ese plazo: el informe puede conservar una explicación resumida, fecha, resultado y hash, pero no la evidencia personal o cruda;
  * reclamación, investigación o legal hold: conservación excepcional, limitada al expediente afectado.
  La política debe indicar el plazo máximo concreto del informe público. Recomiendo 12 meses desde su publicación o hasta que sea sustituido, lo que ocurra antes. Si el sello o la ficha necesita mantenerse más tiempo, debe existir una nueva versión o renovación documentada, no una conservación indefinida del expediente original.
  
  A2. Texto alternativo de logs
  La redacción propuesta no se aprueba como fórmula definitiva porque admite que el fichero activo y los logs del sistema superen 30 días sin fijar un límite real.
  No puede publicarse «se eliminan, como regla general, a los 30 días» si técnicamente no se cumple en los componentes relevantes. El RGPD exige minimización, conservación limitada y seguridad adecuada.
  Texto aprobado:
  Otros componentes técnicos pueden conservar durante un plazo limitado datos de conexión necesarios para la seguridad, la operación y la reproducción de los análisis. Los registros rotados, los ficheros activos y los registros del sistema se eliminan o anonimizan dentro de los 30 días, salvo que exista una incidencia, reclamación, investigación o deber legal documentado que justifique una conservación más larga.
  Esto exige:
  * rotación forzada del fichero activo;
  * límite máximo efectivo de 30 días;
  * configuración conocida del registro del sistema;
  * eliminación o anonimización verificable.
  La redacción completada por el nodo no queda aprobada como autoridad del dictamen; debe utilizarse únicamente si coincide con esta decisión.
  
  A3. Política de privacidad tras access_log off
  Debe sustituirse la afirmación concreta sobre nginx por:
  DesarrolloSeguro puede tratar datos técnicos generados durante los análisis y por sus componentes de infraestructura, como fecha y hora, dominio examinado, resultados de conexión, eventos de error, datos técnicos de seguridad y referencias de evidencia. Actualmente, el servidor web no genera registros persistentes de acceso ordinario y conserva únicamente registros de error necesarios para diagnosticar fallos y proteger la infraestructura. Estos registros se conservan durante un plazo limitado y se eliminan o anonimizan dentro del plazo indicado en esta política, salvo que exista una incidencia, reclamación, investigación o deber legal que justifique una conservación adicional.
  Si los errores contienen IP, debe indicarse:
  Los registros de error pueden incluir temporalmente la dirección IP asociada a la petición, con acceso restringido y finalidad de diagnóstico y seguridad.
  No debe decirse que nginx registra método y URI completa si ya no lo hace.
  
  A4. Legal hold
  Las purgas ordinarias continúan para datos no relacionados con el hold.
  El hold debe fijar: servicio o componente; intervalo temporal; categorías de registros; motivo; persona autorizante; fecha de revisión; fecha de levantamiento o condición de cierre.
  La práctica aprobada es: 1. copiar y aislar los registros relevantes; 2. cifrar la copia; 3. registrar su hash e integridad; 4. restringir el acceso; 5. continuar rotando y purgando los ficheros activos no afectados.
  No basta con cifrar las copias rotadas si el error_log activo sigue conteniendo datos incluidos en el hold. Debe copiarse primero y después rotarse o sustituirse el fichero activo.
  Un reinicio planificado de la base de datos para rotar logs es aceptable si: está documentado; no altera los datos de negocio; existe copia íntegra de los logs sujetos al hold; se conserva la continuidad temporal de la evidencia.
  
  A5. Logs de PostgreSQL
  Es jurídicamente preferible la opción (a): recrear o rotar el contenedor en una ventana planificada para garantizar el plazo de 30 días.
  Debe hacerse sin perder registros relevantes ni afectar la disponibilidad más allá de lo previsto. La opción (b) solo es admisible como excepción documentada cuando la rotación no sea técnicamente viable.
  
  B. Hostnames y analítica
  
  B1. Sufijos internos
  Se aprueba rechazar .lan, .home, .corp, .intranet y .localdomain como política de auditoría pública, pero no deben presentarse todos como dominios reservados por una norma.
  Además, debe rechazarse home.arpa, incluido el nombre exacto home.arpa, porque es un dominio de uso especial y no globalmente único para redes domésticas.
  La lista mínima debe incluir: localhost; .localhost; .test; .example; .invalid; .local; home.arpa; .home.arpa.
  La misma regla puede aplicarse en V1, pero el mensaje debe decir:
  Este nombre pertenece a un espacio reservado, especial o destinado a redes internas y no puede utilizarse para una auditoría pública.
  
  B2. Cookie _ga
  No debe retirarse del catálogo.
  Google documenta _ga como una cookie de primera parte que almacena un client ID para distinguir usuarios y sesiones.
  La cookie puede reconocerse cuando: el nombre exacto es _ga o una variante documentada; se observa su instalación o lectura; el contexto confirma Google Analytics o Google Tag.
  Esto no revalida las reglas retiradas de /collect o /g/collect. La cookie y la petición son comprobaciones separadas.
  Texto para una petición indeterminada:
  Se observó una petición a un dominio asociado a servicios de Google que incluía un identificador o parámetro de correlación. No se ha podido confirmar mediante documentación actual el producto concreto ni su finalidad efectiva.
  Si se observa _ga con la documentación y el contexto adecuados:
  Se observó una cookie _ga, que la documentación de Google describe como identificador de cliente utilizado para distinguir usuarios y sesiones en Google Analytics.
  
  C. Declaraciones de políticas y rectificaciones
  
  C1. Sinónimos
  La lista «técnica(s)» y «necesaria(s)» es insuficiente. Debe incluir, como mínimo: estrictamente necesaria; imprescindible; funcional; preferencias; personalización; seguridad; sesión; consentimiento; gestión del CMP.
  La lista no debe prevalecer automáticamente sobre el comportamiento observado.
  La declaración del sitio es una fuente atribuida, no una exención jurídica automática. Si el sitio llama «técnica» a una cookie de seguimiento, deben prevalecer los hechos observados y la evidencia técnica.
  Regla aprobada:
  La declaración del sitio se conserva como información atribuida. La clasificación de DesarrolloSeguro se basa en la evidencia observada, la documentación disponible y las reglas del catálogo.
  
  C2. Rectificaciones RE-3
  «Versión revisada» no puede significar únicamente versión de reglas más SHA-256.
  Debe conservarse: versión anterior; versión nueva; hash de ambas; fecha y hora UTC; motivo; elemento afectado; persona o proceso que aprobó la rectificación; relación entre la rectificación y el informe original.
  El historial no debe desaparecer a los 90 días junto con la evidencia ordinaria. Debe mantenerse mientras el informe pueda producir efectos y, como regla de gobierno interno, durante un plazo superior definido para reclamaciones. Recomiendo cinco años, salvo que la política de riesgos establezca otro plazo justificado.
  El motivo «cambio posterior del sitio» queda excluido de una rectificación histórica. Debe publicarse como:
  El sitio fue observado posteriormente con un comportamiento diferente.
  No debe presentarse como error del informe original si el informe era correcto en la fecha de su observación.
  
  D. Seguridad
  
  D1. Literales del tope HTTP
  Se aprueban los tres, cada uno para su caso:
  C1: La portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS.
  C2: La navegación a la portada termina en una dirección HTTP, sin cifrar.
  C3: La portada solicitada por HTTPS redirige a una dirección HTTP, sin cifrar.
  El tope solo debe aparecer cuando el hecho correspondiente esté acreditado.
  
  D2. Alcance de la exposición
  Un 3xx que apunta a http:// no basta por sí solo si no existe contenido, navegación efectiva o transmisión relevante por HTTP.
  La exposición efectiva existe cuando: se recibe contenido por HTTP; la navegación sigue la redirección y termina en HTTP; se transmiten datos en la petición HTTP; el flujo entrega recursos o información por HTTP.
  Una redirección HTTP→HTTP a otro host es, como mínimo, un hecho técnico. No justifica por sí sola el tope de 50. Podría generar un hallazgo independiente únicamente si se acredita una exposición efectiva.
  
  D3. Criterios de Seguridad
  1. HSTS activa válida — Se aprueba la opción (a): HSTS activa válida cuando max-age > 0 y la cabecera cumple las reglas sintácticas aplicables. No se establece ahora un umbral adicional. Una duración corta puede mostrarse como observación técnica, pero no debe convertirse en penalización sin una regla específica aprobada.
  2. Cabeceras presentes pero débiles — Se aprueba provisionalmente la opción (c): mientras no exista una regla aprobada para validar el contenido, solo se penaliza la ausencia. Cuando se defina la validación: una CSP presente pero inválida podrá tener una penalización propia; X-Content-Type-Options debe contener un valor válido; la protección de incrustación debe aceptar frame-ancestors eficaz o X-Frame-Options válido; Referrer-Policy debe tener un valor reconocido. No se debe penalizar simultáneamente ausencia e invalidez de la misma cabecera.
  3. Cookies de autenticación — Se aprueba la opción (a), con precisión: una cookie de autenticación se trata como cookie de sesión o identificación a efectos de Secure, HttpOnly y SameSite, aunque tenga duración persistente. No se excluye por el mero hecho de llamarse «autenticación».
  4. Varias cookies sin protección — Se aprueba la opción (c): se penaliza una vez por cada protección ausente en el conjunto de cookies aplicables. No se penaliza por proveedor ni se multiplica por cada cookie, porque produciría una puntuación dependiente del número de cookies y no de la gravedad del control omitido. Se mantiene el techo conjunto de 15.
  5. HSTS sin respuesta HTTPS evaluable — Se aprueba la opción (a) cuando se intentó evaluar HTTPS pero no fue posible obtener una respuesta utilizable: HSTS: no medida; cobertura reducida; informe provisional; sin penalización automática de 5. Si se acredita que el sitio solo ofrece HTTP, C3 cubre la exposición y HSTS no debe penalizarse adicionalmente.
  
  E. Nota y metodología
  
  E1. Tabla de Privacidad y Legal
  La tabla de siete controles puede aprobarse como estructura, pero no se aprueban todavía los pesos sin revisar el contenido de PL1.md.
  Si los cuatro controles de Privacidad y los tres de Legal tienen la misma importancia interna: Privacidad: 35 / 4 = 8,75 por control; Legal: 35 / 3 = 11,67 por control; Rendimiento: 10; Seguridad: 20, repartidos según su propia tabla.
  Los 3,33 puntos corresponden únicamente a una división igual de Seguridad entre seis controles; no deben trasladarse automáticamente a Privacidad o Legal.
  L1 y L3 no pueden sumar 50 + 50 sobre los mismos hechos. Solo pueden acumularse si: miden obligaciones distintas; tienen evidencias distintas; existe una remediación distinta; la rúbrica lo explica expresamente. Si describen el mismo hecho desde dos nombres diferentes, debe aplicarse una sola penalización.
  
  E2. Perfil No aplica en Rendimiento
  Texto aprobado:
  No aplica a este sitio o servicio. Este perfil no forma parte de la evaluación correspondiente.
  Efecto: queda fuera del denominador; no suma ni resta; no vuelve provisional el informe; no se sustituye por el otro perfil.
  Si el perfil sí corresponde pero no pudo medirse, el estado debe ser No evaluada, con nota provisional y cobertura incompleta.
  
  E3. Tope técnico por TLS
  El tope aplicado a las cuatro categorías solo es coherente si cada una acredita exposición efectiva de forma independiente.
  No debe aplicarse automáticamente a cualquier error de certificado. Procede cuando el usuario queda realmente expuesto a: certificado no válido en el host utilizado; certificado que no identifica el host solicitado; conexión HTTPS que no puede autenticarse; flujo que entrega el servicio sin una conexión HTTPS válida.
  El tope se aplica una sola vez por informe, aunque concurran varias categorías TLS. Las penalizaciones de Seguridad pueden mantenerse, pero el tope no se suma como otra resta.
  Texto común:
  La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica TLS acreditada y con exposición efectiva en el flujo observado.
