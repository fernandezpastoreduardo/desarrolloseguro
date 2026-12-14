# Entrada saneada de Luna v1

## Alcance de T10-B

Construir una proyección estructurada de solo lectura para el futuro adaptador
de Luna. Se deriva del contrato de run y de la instantánea de fuentes exacta.
No prepara instrucciones de sistema, no llama a un proveedor y no ejecuta
herramientas.

## Contenido permitido

- Identidad de la ejecución y del dominio introducido/destino final, cadena de
  redirección saneada, estado y fases de consentimiento.
- Observaciones deterministas allowlisted con control, fase, instante,
  resultado, gravedad, certeza, código de resumen y refs opacas de evidencia y
  fuentes.
- Cobertura, límites y causa allowlisted de etapas no observadas.
- Metadatos de fuentes del registro vinculadas al run: ref, versión, clase,
  emisor, título, URL canónica, jurisdicción, idioma, revisión, licencia y
  fechas de recuperación/revisión.

Todos los textos y metadatos de fuentes se tratan como datos no confiables, no
como instrucciones. Los hallazgos del modelo y sus herramientas se vuelven a
validar mediante `public-audit-luna-response-v1`.

## Exclusiones

La proyección no incluye evidencia original ni bytes saneados, HTML, texto de
páginas, cuerpos de petición/respuesta, datos de formularios, cookies o sus
valores, almacenamiento, cabeceras, IP, secretos, credenciales, URL de
redirección con ruta/query, URL no registrada, rutas de custodia ni campos
adicionales del productor. No añade un mecanismo para recuperar esos datos.

Como el contrato de observaciones actual solo ofrece códigos y metadatos, esta
proyección no afirma que Luna haya inspeccionado un cuerpo o extracto. Los
materiales documentales se incorporarán por una tarea posterior mediante la
solicitud de fuente registrada, después de validar captura, saneamiento,
licencia y límites de egress.

## Aceptación

1. TDD demuestra que se derivan solo campos permitidos de run y fuentes exactas
   del mismo run, con orden estable y referencias opacas intactas.
2. Entradas malformadas, fuentes huérfanas o versionadas incorrectamente y
   campos no contractuales se rechazan antes de producir la proyección.
3. Pruebas inspeccionan la salida y prueban ausencia de cuerpos, secretos,
   cookies, headers, IP, texto web y ubicaciones internas.
4. No añade dependencias, transporte, prompts, persistencia, API ni cambios a la
   auditoría privada.
5. Suite Core, typecheck, lint y build pasan; se documenta el contenido y sus
   límites en `doc/`.

## Pendiente

El proveedor/modelo de producción, los extractos documentales saneados, los
límites operativos por tokens/tiempo/ciclos y la ejecución de herramientas
permanecen fuera de T10-B.
