# Necesidad y ponderación del interés legítimo: imagen recortada de la primera capa

Estado: redactado por el agente técnico para revisión del abogado. **No es texto del abogado** (marcador: `PENDIENTE-DICTAMEN-45-LITERAL`; el dictamen 45 literal llega con el lote 11 y, si trae una ponderación propia, sustituye a esta). Base: artículo 6.1.f del RGPD. Responsable: el de la política de privacidad.

## 1. Tratamiento

Imagen de dos zonas (franja inferior y centro) de la primera vista de una página **pública**, sin iniciar sesión ni interactuar, cuando no se ve aviso de consentimiento y se instalan cookies no exentas. Detalle técnico: `public-audit-v2-visual-evidence.md`.

## 2. Interés perseguido

Acreditar, poder revisar, reproducir y defender una afirmación concreta que se publica sobre un sitio identificado («no se mostró ningún mecanismo de consentimiento») y que limita su nota a 39. Sin prueba de lo que se veía, el titular no puede contradecirla con datos ni el responsable sostenerla.

## 3. Necesidad

- Los datos técnicos (DOM, cookies, instantes) muestran lo que el detector reconoció, no lo que una persona vio: un aviso dibujado en lienzo, imagen o marco no reconocido solo se descarta con la imagen.
- Alternativas descartadas: guardar solo el DOM (más texto y más datos, y no prueba la apariencia); guardar un hash sin imagen (no permite revisar); captura de página entera (más datos de los necesarios).
- Sin imagen no se aplica el tope: el tratamiento es necesario solo para ese resultado.

## 4. Ponderación

Riesgo: la primera vista de una web pública puede mostrar nombres o fotos de personas. Expectativa: es contenido que el propio sitio publica a cualquier visitante anónimo.

Garantías que inclinan la balanza:

1. Recorte limitado a donde estaría el aviso, no la página entera.
2. Campos de formulario tapados; sin sesión iniciada ni datos introducidos.
3. Solo cuando hay un hallazgo que acreditar (sin aviso y con cookies no exentas, con tope aplicado).
4. Cifrado AES-256-GCM con clave fuera de la base de datos.
5. Sin publicación: el informe solo lleva el hash.
6. Acceso interno, con persona y motivo, registrado de forma inmutable.
7. Borrado automático a 90 días, salvo conservación por reclamación, investigación o deber legal.
8. Sin transferencias ni destinatarios nuevos (misma infraestructura); sin elaboración de perfiles ni reconocimiento de personas.

Conclusión: el interés prevalece con esas garantías. Oposición: por el correo de la política; atendida la oposición fundada, se borra la imagen con `delete` (queda solo el hash) salvo que exista una conservación legal activa.

## 5. Revisión

Revisar si cambia el recorte, el plazo, el acceso o los destinatarios.
