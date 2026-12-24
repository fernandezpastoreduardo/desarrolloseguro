# Dictamen 24 del abogado (Consulta 24, 2026-12-24)

Prevalece por la norma 32 de `AGENTS.md`. Sección 1 (TLS) aplicada en `public-audit-v2-transport-findings.md`, sección «Certificado TLS no válido». Las secciones 2, 3, 5, 6 y 7 pertenecen a otras unidades (HSTS, storage, logs, textos T7 y nota provisional T1) y no se aplican en esta.

Dictamen del abogado a la Consulta 24 (2026-12-24). Prevalece por norma 32.

## 1. Certificado TLS no válido
- NO es incumplimiento legal acreditado de aplicación general: publicar HALLAZGO TÉCNICO, no «infracción/incumplimiento/sitio inseguro». Casos publicables: caducado, aún no válido, nombre no coincidente, autofirmado/no confiable (hallazgo técnico acreditado); cadena incompleta (si la validación falla de forma reproducible); revocado (solo con comprobación fiable y reproducible); error puntual de herramienta = no publicar como confirmado (no concluyente); válido en otro host = solo afecta al host observado; CDN/proxy distinto = evaluar el endpoint realmente accesible.
- Evidencia mínima: host, fecha/hora, certificado recibido, cadena, autoridad de confianza, nombre observado, error de validación. Fallo aislado no reproducible = no concluyente.
- Tope: NO hay tope legal de 50 por certificado inválido. Tope TÉCNICO 50 solo si la matriz de DesarrolloSeguro lo aprueba expresamente para la categoría Y se acredita que el usuario no puede establecer una conexión HTTPS autenticada con el host examinado. No aplicar si: error solo en ruta secundaria; existe otro host bien configurado; certificado válido para la navegación realmente ofrecida; falla solo una validación auxiliar no usada por navegadores.
- Literales: título «El certificado TLS del sitio no es válido para la conexión observada»; descripción «Durante el análisis, la conexión HTTPS a [dirección examinada] no pudo validarse correctamente: [motivo técnico]. El resultado describe la conexión observada por la herramienta y no determina por sí solo la existencia de una infracción legal.»; no reproducible «Se observó un error de validación TLS durante el análisis, pero no pudo reproducirse de forma suficiente para confirmarlo como una deficiencia persistente.»

## 2. HSTS (RFC 6797)
- `preload=1`: directiva no reconocida; si max-age válido y resto conforme → HSTS activa, preload ignorada; nunca afirmar inclusión en lista preload. Literal: «Se observó una política HSTS activa. La cabecera incluía una directiva preload con un formato no reconocido; este análisis no acredita la inclusión del dominio en una lista preload.»
- `includeSubDomains=1`: cabecera completa no conforme, no activa. Directiva repetida: cabecera completa ignorada (no elegir la primera repetición).
- Literales: activa «Se identificó una política HSTS activa en la respuesta HTTPS examinada.»; no conforme «No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.»; max-age=0 «La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.»; varias «Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.»

## 3. SP-1 lectura de storage
- Leer valor = tratamiento de datos personales si identifica/correlaciona. No conservar valor bruto por defecto. Conservar: nombre de clave, tipo, longitud, momento, estado antes/después, valor categorizado, HMAC con secreto no publicado (no hash simple), fragmento enmascarado solo si estrictamente necesario. Enmascarar correos, teléfonos, DNI/NIE, tokens, ids publicitarios, sesión, IP, nombres. Publicar nombre de clave, no valor: «Se observó la creación o modificación de una entrada de almacenamiento del navegador antes de la elección del usuario. El valor se omitió por razones de protección de datos.» Lectura incompleta: «No fue posible leer de forma completa el valor almacenado antes de la elección. La comprobación no permite determinar su finalidad.»
- Decisión: se mantiene el comportamiento conservador (storage indeterminado); NO cambiar clasificador.

## 4. Estilo
Hechos observables; separar observación/interpretación/conclusión jurídica; «no observado», «no evaluado», «no concluyente» distintos; alcance temporal y técnico; sin atribuir intención; no usar «cumple/incumple/inseguro/vulnerable/infracción» sin aprobación jurídica. Fórmula: «Durante el análisis se observó [hecho] en [origen o recurso]. Esta observación describe el comportamiento detectado por la herramienta y no permite por sí sola extraer una conclusión jurídica.»

## 5. Logs persistentes
Sin dictamen específico puede mantenerse el régimen provisional con: finalidad documentada, plazo máximo definido, acceso restringido, cifrado, integridad por hash, separación logs operativos/evidencias, eliminación automática, sin secretos. Ausencia de dictamen no autoriza conservar indefinidamente.

## 6. Textos de error T7 (se integran, NO se publican como definitivos)
Red: «No se pudo obtener la página debido a un error de conexión durante la observación.» Tiempo: «La página no terminó de responder dentro del tiempo previsto para esta observación.» Acceso restringido: «El acceso a la página fue restringido durante la observación. No se ha podido determinar si la restricción procede del sitio, de su infraestructura o de la red utilizada.» Formato: «Se localizó un documento o recurso, pero su formato no pudo ser procesado por la herramienta de análisis.» Bloqueo reproducible: «El sitio rechazó de forma reproducible las solicitudes realizadas por la herramienta de análisis.» Fallo interno: «No se pudo completar esta observación debido a un fallo técnico del proceso de análisis.» Regla común (si impide completar): «Este resultado no acredita por sí solo la presencia ni la ausencia de un incumplimiento.» No mostrar códigos internos salvo utilidad real.

## 7. Nota provisional T1
- Sin nota numérica calculable: no fabricar cifra ni mostrar «50». Texto: «Nota provisional no disponible. La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada. La observación quedó incompleta y no permite calcular una nota numérica completa.» + estado Provisional, completitud Incompleta, cobertura (nº de comprobaciones evaluadas), sin sello, exclusión de comparativas.
- Con fórmula de nota parcial definida de antemano: «Nota provisional: [N]/100. La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada. La observación quedó incompleta y la nota podría cambiar con una observación completa.» N = resultado real de comprobaciones evaluadas, nunca valor fijo por el tope.
- No extender automáticamente a TLS/HSTS/otros: solo con tope aprobado, evidencia suficiente, fórmula parcial definida y texto aprobado. Texto de comparación: «Esta nota es provisional y no debe compararse directamente con notas calculadas a partir de una observación completa.»

**Why:** responde a Consulta 24. Choca con código de main: `tls_certificate_expired` cap 50 sin condiciones y literales con «incumplimiento»; preload con valor ya resuelto.
**How to apply:** ajustar evaluador HSTS, hallazgo TLS (literales y condiciones del tope), T7 con textos de la taxonomía, T1 con presentación sin cifra. Ver [[legal-dictamen-23-provisional-note-hsts-storage-adobe-didomi-2026-12-23]].
