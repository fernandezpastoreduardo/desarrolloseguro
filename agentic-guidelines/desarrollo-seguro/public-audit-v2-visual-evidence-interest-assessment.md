# Necesidad y ponderación del interés legítimo: imagen recortada de la primera capa

Autor: DesarrolloSeguro. Fecha: 25 de diciembre de 2026. Base: artículo 6.1.f del RGPD. Responsable del tratamiento: el que identifica la política de privacidad.

## 1. Tratamiento

Imagen de dos zonas (franja inferior y zona central) de la primera vista de una página **pública**, sin iniciar sesión ni interactuar, cuando no se ve aviso de consentimiento y hay tecnologías no exentas. Se guarda solo si con ella se aplica el tope de 39. Detalle técnico: `public-audit-v2-visual-evidence.md`.

## 2. Finalidad

Verificar, reproducir y defender un resultado que afecta a un tercero: el informe afirma que un sitio identificado no mostró ningún aviso antes de usar tecnologías no exentas y por ello limita su nota a 39. El interés es de DesarrolloSeguro, de quien recibe el informe y del propio titular del sitio, que puede contradecir la afirmación con la misma prueba.

## 3. Necesidad

El dictamen 44 exige evidencia visual conservada de cada carga para aplicar el tope 39. La evidencia técnica sola (DOM, cookies, instantes) no basta: recoge lo que el detector reconoció, no lo que una persona veía; un aviso dibujado como imagen, en un lienzo o dentro de un marco no reconocido solo se descarta mirando la pantalla. Sin imagen no hay tope.

## 4. Alternativas descartadas

- **No guardar nada** (ni imagen ni prueba visual): el resultado no se podría verificar ni defender, y no se podría aplicar el tope.
- **Guardar la página completa**: añade datos personales y contenido ajeno a la cuestión, que es si había aviso donde se muestran los avisos.

## 5. Minimización

- Solo cuando no se ve aviso y hay tecnologías no exentas.
- Recorte de las dos zonas, nunca la página entera; máximo 100 000 bytes por recorte.
- Campos de formulario tapados antes de capturar.
- Sin sesión iniciada, sin datos introducidos y sin interacción con la página.
- La dirección guardada no lleva consulta, fragmento ni credenciales.

## 6. Expectativa razonable

La página es pública: el sitio muestra esa vista a cualquier visitante anónimo. Quien aparece en ella puede esperar que se vea y que una revisión técnica del sitio la compruebe; no espera que se difunda ni que se use para otra cosa, y no se hace.

## 7. Impacto y garantías

Riesgo: la primera vista puede contener nombres, fotografías u otros datos de personas. Garantías:

1. Cifrado en reposo AES-256-GCM, con la clave fuera de la base de datos.
2. Acceso solo interno, con persona y motivo, anotado en un registro que no se puede modificar.
3. Borrado automático a los 90 días, salvo reclamación, investigación o deber legal que obligue a conservarla. Las copias de seguridad de la base no conservan las imágenes: excluyen los datos de su tabla. Por eso una imagen borrada o una base restaurada no la recupera; el informe mantiene su hash.
4. La imagen no se publica ni se sirve por ninguna API; el informe solo lleva su hash.
5. Sin destinatarios ni transferencias nuevos, sin perfiles y sin reconocimiento de personas.
6. **Oposición:** por el correo de la política de privacidad. Si se estima, la imagen se borra (`delete`) y queda solo el hash, salvo conservación legal activa.
7. **Versión enmascarada:** hoy no existe ninguna función que la genere. Si alguien la pide, se prepararía a mano una copia con los datos personales tapados a partir de la imagen descifrada, sin alterar la original (a la que corresponde el hash) y borrando las copias de trabajo al entregarla.

## 8. Conclusión y revisión

El interés legítimo prevalece: la página es pública, el dato se limita a lo necesario para sostener un resultado concreto y las garantías reducen el impacto. Si cambian el recorte, los supuestos de captura, el plazo, el acceso o los destinatarios, o un criterio jurídico lo exige, se revisa antes de aplicar el cambio. Revisión ordinaria: **25 de junio de 2027**.
