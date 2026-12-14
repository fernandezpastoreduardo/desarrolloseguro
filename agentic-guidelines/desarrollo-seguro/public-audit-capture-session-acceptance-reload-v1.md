# Recarga después de aceptar en la sesión pública v1

## Alcance

Añadir una recarga controlada tras la aceptación, dentro de la misma sesión
Chromium, página, contexto, proxy y observador CDP. La recarga produce una
observación nueva del estado visible del CMP y el tráfico de la recarga sigue
etiquetado como `accepted`. Este incremento no ejecuta retirada ni afirma que
el consentimiento persistió.

## Comportamiento

- Solo se admite `reload_after_accept` ligado al `requestId`, `turnId: 2`, ID
  del snapshot y fase `accepted` de esa sesión.
- La navegación repite la URL actual del documento. El gate existente debe
  autorizar cada petición: destinos fuera de alcance, métodos distintos de
  `GET`/`HEAD`/`OPTIONS`, cuerpos y credenciales siguen bloqueados antes de
  conectar.
- La acción no admite URL, selector ni parámetros aportados por Luna. El
  navegador no ejecuta JavaScript inyectado ni abre otro contexto.
- Después de `DOMContentLoaded` y de la ventana de observación existente, se
  captura una nueva UI y timeline con `phase: accepted`, `turnId: 3` e ID nuevo.
- Si la recarga o captura no termina de forma completa, se devuelve una causa
  técnica explícita y no se marca la aceptación como persistida.
- Rechazo directo termina igual que antes. Aceptación ahora permite recargar;
  el caller puede cerrar antes de pedir la recarga.

## Aceptación TDD

1. Los parsers vinculan recarga a un snapshot `accepted` exacto en turno 2 y
   rechazan turno, fase, request o snapshot incorrectos y campos adicionales.
2. El runner conserva el mismo driver, ejecuta una sola recarga después del
   snapshot de aceptación y valida el snapshot `accepted` de turno 3; no
   permite recargar tras rechazo ni más de una vez.
3. La prueba Chromium conserva page/context/CDP/proxy; verifica que la
   cronología incluye tráfico previo y posterior a recargar, con lo posterior
   etiquetado `accepted`, y que el consentimiento no ejecuta una petición con
   cuerpo o fuera del alcance.
4. El runtime devuelve baseline, resultado de aceptación y snapshot recargado;
   falla cerrado ante recarga bloqueada, incompleta, cancelación, respuesta
   malformada o cleanup fallido.
5. Suite Worker/LAB, typecheck, lint, build y Sonar local pasan; `doc/`
   describe el resultado y sus límites. No push/deploy.

## Límites

Una UI visible después de recargar solo permite decidir qué comprobación sigue.
No demuestra por sí misma que todas las preferencias se guardaron, no apaga
toggles ni verifica retirada. Esa conducta corresponde al siguiente contrato
de acción de retirada y a la verificación posterior a su recarga.
