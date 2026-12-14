# Política de admisión de artefactos originales v1

> **Estado del piloto:** esta política de admisión para retención persistente
> queda aplazada junto con la custodia de originales. No conecta ni habilita el
> almacenamiento en el piloto; véase
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance del incremento T08-C

Implementar una decisión determinista y pura sobre si un candidato de bytes
puede pasar a custodia o debe reducirse a metadata/huella. No escribe en disco,
no reserva la cuota por run, no crea referencias de manifiesto y no acredita
cifrado, identidad ni retención del host. Esas garantías pertenecen a los
incrementos posteriores de custodia.

## Contrato de entrada

Cada candidato aporta run UUID, referencia opaca ya vinculada a evidencia del
mismo run, fase de consentimiento, instante UTC, `artifactKind`, media type,
versión de formato/colector, procedencia (`auditor_synthetic` o
`site_observed`) y bytes como `Uint8Array`. El llamador declara el conjunto de
referencias de evidencia del run; la función comprueba el vínculo exacto. Los
valores de entrada nunca se interpolan en rutas, mensajes de error o logs.

## Decisión

- Rechaza con código categórico si el shape/versión/UUID/fecha/tipo/fase no es
  válido, la referencia no pertenece al run, el media type no está en la
  allowlist de T08-B, el texto no es UTF-8 válido, contiene bytes nulos o supera
  1 MiB. No conserva bytes en esos casos.
- Los cuerpos `http_request_body` solo se admiten con procedencia
  `auditor_synthetic`; se analizan marcadores sintéticos y nunca se ejecuta el
  submit ni se transmite el contenido de un formulario.
- Los cuerpos `http_response_body`, `websocket_frame` y `send_beacon_body`
  requieren procedencia `site_observed` y una señal explícita de relevancia
  directa para un hallazgo o control. Si falta, se rechazan para custodia.
- Un detector local v1 busca patrones de credenciales, tokens, datos
  personales y URL con parámetros. Si detecta una señal, no puede inspeccionar
  el cuerpo, o falla, devuelve `metadata_only` con código categórico y longitud
  y SHA-256 calculados localmente. Nunca devuelve el cuerpo en ese resultado.
- Si no detecta patrones, `retain_candidate` significa únicamente que pasó
  estas reglas de admisión; no certifica que no existan datos personales y no
  sustituye revisión ni da permiso para publicar el cuerpo.
- La salida retenible contiene bytes idénticos a la entrada, SHA-256, longitud,
  versión de formato/colector, tipo y fase. No incluye URL, header block,
  query, nombre de fichero ni texto extraído. La salida metadata-only nunca
  contiene bytes.
- Errores internos se convierten en `metadata_only/classifier_failed` cuando
  el hash y longitud de entrada son calculables; si ni siquiera es seguro
  calcularlos, se rechaza. No hay fallback permisivo.

## Aceptación T08-C

1. TDD cubre todos los tipos/fases permitidos, vínculo run/evidencia, UTF-8,
   media types, byte exacto al límite y rechazo justo sobre 1 MiB; el run UUID
   del candidato debe coincidir con el run que aporta el conjunto de
   referencias enlazadas.
2. Fixtures sintéticos para tokens, contraseñas, emails, teléfonos, patrones
   de identificadores y URL con parámetros producen metadata-only; los casos
   benignos admitidos conservan el SHA-256 y longitud reales.
3. Las entradas desconocidas, datos extra, media type no permitido, mismatch de
   run, referencia no asociada, fase inválida y contenido malformado se
   rechazan con códigos estables sin reflejar contenido en el error.
4. Una prueba verifica que el resultado metadata-only no contiene bytes ni
   texto fuente y que el retenible preserva exactamente los bytes admitidos.
5. Se ejecutan pruebas de módulo, typecheck y lint del paquete worker, además de
   la regresión Core necesaria por los tipos compartidos.
6. La documentación humana se añade a `doc/` cuando la política se conecte al
   flujo real; T08-C aislado no anuncia custodia activa.

## Límites

El detector es conservador, local y basado en patrones con fixtures; no puede
demostrar la ausencia de todo dato personal o secreto. La incertidumbre,
formato no reconocido o error produce metadata/huella o rechazo, nunca permiso
automático. La política no convierte sospecha en hallazgo ni altera la rúbrica.
