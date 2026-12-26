# Necesidad y ponderación del interés legítimo: registro técnico de las comunicaciones anteriores a la elección

**BORRADOR pendiente de revisión del abogado.** Redactado el 26 de diciembre de 2026 a partir del código y del dictamen 52
(conservación de evidencia: «interés legítimo (art. 6.1.f RGPD) en verificar, reproducir, acreditar y defender los
resultados publicados»; faltaba documentar la ponderación). Responsable: el que identifica la política de privacidad.

## 1. Tratamiento

Cuando el análisis de la portada pública, sin sesión y sin interacción, observa comunicaciones o almacenamiento antes de
cualquier elección (controles P5, P6 y P7), guarda un registro cifrado junto al informe:

- **Clarity (P5):** origen y ruta del destino sin consulta, método, hora y momento desde la navegación, tamaño y hash del
  cuerpo, nombres de campo, identificadores solo como hash truncado, y una muestra con la dirección y el título de la
  página (correos y códigos recortados), el agente de usuario del navegador de análisis y tipos de evento.
- **Envíos (P6):** servidor destino, propio o de tercero, método, tipo y resultado, clases de identificador y de dato,
  nombres de campo, hora y momento. Sin valores, rutas ni cuerpos.
- **Almacenamiento y reCAPTCHA (P7):** proveedor, finalidad, nombre de la cookie o clave, señales de reCAPTCHA y momento
  de lectura. Sin valores.

Los datos proceden del navegador de análisis, no de visitantes del sitio. Pueden aparecer datos de personas si el sitio
los pone en el título, la ruta o el nombre de un campo.

## 2. Finalidad e interés

Verificar, reproducir, acreditar y defender un resultado publicado que afirma un hecho sobre un sitio identificado y le
resta puntos. El interés es de DesarrolloSeguro, de quien lee el informe y del titular del sitio, que puede contrastar la
afirmación.

## 3. Necesidad

El informe no resta si el registro no se puede guardar. Sin él solo quedaría la afirmación, sin forma de comprobar qué se
observó, hacia dónde y cuándo. Alternativas descartadas: no guardar nada (no habría resultado defendible) y guardar URL,
cuerpos o valores completos (más datos de los necesarios).

## 4. Minimización

- Solo cuando hay un hecho que registrar; como máximo dos cargas limpias.
- Detalle de 8 192 bytes como máximo por registro; los envíos sobrantes se descartan y se marca el recorte.
- Sin valores de cookies, claves ni identificadores (en P5, solo hash truncado).
- La comparación entre las dos cargas usa huellas que viven solo en memoria.

## 5. Expectativa razonable

La portada es pública y lo registrado es el comportamiento técnico que el propio sitio provoca en cualquier visitante
anónimo. El registro no se publica.

## 6. Impacto y garantías

1. Cifrado AES-256-GCM en el worker, con subclave propia; la base de datos no tiene la clave.
2. Sin ruta HTTP. Acceso interno (`list`, `read`, `delete`) con persona y motivo, anotado en una tabla que no admite
   modificación.
3. El detalle se purga a los 90 días. Referencia, fecha, hash y resultado se conservan mientras exista el informe. Una
   conservación activa (reclamación, investigación o deber legal) impide ambos borrados.
4. Las copias de seguridad excluyen los datos de la tabla de detalle.
5. **Oposición:** por el correo de la política de privacidad; `delete` borra el detalle y el resumen de la referencia.
6. Sin destinatarios ni transferencias nuevos, sin perfiles.

## 7. Conclusión provisional y puntos para el abogado

Con esos límites, el borrador concluye que el interés legítimo prevalece. Quedan por confirmar: si el recorte automático
de correos y códigos en el título y la ruta es suficiente; si el resumen puede conservarse tanto como el informe; y que la
política describa también los nombres de campo, cookie y clave. Revisar si cambian los datos, plazos, acceso o
destinatarios.
