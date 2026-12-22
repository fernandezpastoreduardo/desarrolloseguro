# Anexo al dictamen jurídico n.º 15. Enmascarado de datos personales en URL y documentos identificativos

Fecha de recepción: 2026-12-22. Ámbito: España y UE. Destinatario: DesarrolloSeguro. Respuesta a las cuestiones 7 y 8 (userinfo y DNI/NIE) planteadas tras la revisión dotese de pruebas. Amplía los criterios de minimización de los dictámenes n.º 13 y 14.

## 7. Correos electrónicos en el componente userinfo de una URL

Dictamen: favorable a su enmascarado obligatorio como medida interna de protección de datos. La naturaleza de dato personal no depende del componente técnico (contenido de página, URL, cabecera HTTP, registro de navegación). El componente userinfo presenta además riesgo adicional: puede contener nombres de usuario, contraseñas u otras credenciales. Se recomienda eliminar o enmascarar íntegramente el componente userinfo, con independencia de que contenga un correo reconocible.

### 7.a. Tratamiento aprobado

| Elemento | Tratamiento |
|---|---|
| Correo electrónico en userinfo | Enmascarar |
| Correo codificado mediante percent-encoding | Enmascarar |
| Nombre de usuario en userinfo | Enmascarar |
| Contraseña en userinfo | Eliminar o enmascarar |
| Userinfo de naturaleza desconocida | Enmascarar íntegramente |
| Dominio de destino | Conservar |
| Puerto | Conservar |
| Ruta, parámetros y fragmento | Someter a las reglas generales de minimización |

### 7.b. Ejemplos

| URL original ficticia | URL conservada |
|---|---|
| `https://usuario@example.com/` | `https://example.com/` |
| `https://usuario%40correo.es@example.com/` | `https://example.com/` |
| `https://usuario:clave@example.com/` | `https://example.com/` |
| `https://usuario@example.com/politica` | `https://example.com/politica` |

Se recomienda eliminar el componente completo cuando la URL deba conservarse como enlace válido y usar la etiqueta `[USERINFO ENMASCARADO]` cuando sea necesario dejar constancia documental del enmascarado.

### 7.c. Condiciones técnicas

- El tratamiento debe hacerse mediante un **analizador estructurado de URL**, no solo con expresiones regulares.
- El enmascarado se aplica **antes** de la persistencia, el registro en logs, la publicación o el envío a Luna. Deben contemplarse las URL en mensajes de error, evidencias de red y cadenas de redirección.
- Cuando la eliminación pueda afectar al significado probatorio, debe registrarse que la URL ha sido sometida a una transformación de minimización.

Fundamento: arts. 4.1, 5.1.c, 5.1.f, 25 y 32 RGPD; RFC 3986 §3.2.1 (desaconseja contraseñas en userinfo).

## 8. Enmascarado de DNI y NIE

Dictamen: favorable a incorporar DNI y NIE al catálogo de enmascarado obligatorio. Son datos personales que identifican inequívocamente a personas físicas; no son categorías especiales del art. 9 RGPD, pero presentan riesgos de suplantación, correlación y uso indebido. Su conservación no es ordinariamente necesaria para las comprobaciones: enmascarado completo por defecto.

### 8.a. Etiquetas definitivas

| Tipo | Etiqueta |
|---|---|
| DNI | `[DNI ENMASCARADO]` |
| NIE | `[NIE ENMASCARADO]` |
| Identificador personal indeterminado | `[IDENTIFICADOR ENMASCARADO]` |

### 8.b. Criterios de detección

| Formato | Tratamiento |
|---|---|
| Ocho cifras y letra de control válida de DNI | Enmascarar |
| NIE con prefijo X, Y o Z, siete cifras y letra de control válida | Enmascarar |
| DNI o NIE con espacios, puntos o guiones | Normalizar para detectar y enmascarar |
| Identificador con letra de control incorrecta pero contexto inequívoco de DNI/NIE | Enmascarar |
| Número de ocho cifras sin contexto identificativo | No clasificar automáticamente como DNI |
| Identificador ambiguo potencialmente personal | Criterio conservador de enmascarado |

La validación de la letra de control reduce falsos positivos pero no es condición excluyente cuando el contexto permita identificar razonablemente el documento.

### 8.c. Ejemplos

| Original ficticio | Conservado |
|---|---|
| `DNI: 12345678Z` | `DNI: [DNI ENMASCARADO]` |
| `NIE: X1234567L` | `NIE: [NIE ENMASCARADO]` |
| `Documento: 12.345.678-Z` | `Documento: [DNI ENMASCARADO]` |
| `Referencia técnica: 12345678` | Conservar si es necesaria y no hay indicios de identificación personal |

### 8.d. Alcance

Aplica a fragmentos de políticas, URL y parámetros, cabeceras HTTP, registros de aplicación, evidencias de red, capturas de pantalla (ocultación visual cuando proceda), datos enviados a Luna (previamente al envío) e informes públicos. La detección textual no garantiza identificar documentos en fotografías, imágenes o documentos escaneados; esa limitación debe contemplarse en las medidas de minimización visual.

### 8.e. Excepciones

Solo es admisible conservar un identificador personal íntegro con necesidad probatoria concreta, base jurídica adecuada y medidas reforzadas. La conservación excepcional debe documentarse y no autoriza su publicación ni su comunicación a proveedores externos.

Fundamento: arts. 4.1, 5.1.c, 5.1.e, 5.1.f, 25, 32 y 87 RGPD.

## 9. Resolución consolidada

| Cuestión | Decisión |
|---|---|
| Correos en userinfo | Enmascarado obligatorio según metodología |
| Componente userinfo completo | Eliminación o enmascarado por defecto |
| Credenciales presentes en URL | Eliminación o enmascarado |
| URL codificadas | Detección mediante análisis estructurado |
| DNI | Enmascarado completo |
| NIE | Enmascarado completo |
| Validación de letra de control | Recomendada, no excluyente |
| Enmascarado antes del envío a Luna | Sí |
| Enmascarado antes de persistencia ordinaria | Sí |
| Conservación excepcional del original | Solo con necesidad justificada |
| Penalización del sitio auditado por estos datos | Ninguna por su mera presencia |

No se considera necesario bloquear la integración de estas medidas en el motor V2.

Reservas: el RGPD no establece obligación literal y universal de enmascarar todos los DNI, NIE o userinfo; su carácter obligatorio en DesarrolloSeguro deriva de los principios de minimización, necesidad y protección desde el diseño al alcance de sus auditorías. Etiquetas, algoritmos y reglas son decisiones metodológicas; no se ha inspeccionado la implementación ni verificado en tiempo real las referencias normativas.
