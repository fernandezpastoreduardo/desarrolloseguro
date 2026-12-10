# Traspaso visual efímero de captura pública v1

## Alcance T08-I.3.2

Transportar al worker, dentro de la respuesta efímera del proceso browser, la
captura visual y semántica saneada de la fase inicial. El navegador no recibe
credenciales ni llama al proveedor. Este cambio no conecta aún el broker ni
Luna, no ejecuta acciones de consentimiento, no sigue estados
aceptar/rechazar/retirar, no habilita POST y no persiste la evidencia.

## Límites

- El runner captura `before_consent` con
  `capturePublicAuditConsentUiV1` mientras el contexto y sesión CDP existen.
  Reutiliza sus máscaras y allowlists; no captura HTML, cuerpos de tráfico,
  cookies, valores de storage ni nodos/atributos fuera de su proyección.
- El protocolo añade un único `consentUiCapture` de forma exacta: `status`,
  `causeCode`, `phase`, dimensiones `viewport`, PNG Base64 o `null`, y nodos
  semánticos filtrados. El parser vuelve a validar el artefacto y el enlace al
  `requestId`; los campos desconocidos se rechazan.
- El PNG solo viaja en memoria por stdout capturado del contenedor a su worker
  padre. Máximo 512 KiB PNG y máximo 1 MiB la respuesta completa. Docker tiene
  `log-driver=none`; stdout no se imprime ni se escribe a logs. En este
  incremento no se crea consumidor ni archivo; no persistir, registrar ni
  incluir bytes en informes/históricos.
- La imagen/árbol son contenido público hostil. Solo Luna puede verlos si el
  broker valida una petición `inspect_consent_ui`; `store:false`, esquema
  estricto, sin herramientas ni historial, según T10-H4. No se envían API keys
  ni evidencia bruta de navegación.
- Si captura o presupuesto falla, se conserva causa categórica y la respuesta
  sigue parcial; no se inventa una interpretación ni se completa la cobertura.
- Rechazo/aceptación/retirada y tráficos POST sintéticos requieren otro
  incremento y autorización técnica separada. No se consideran cubiertos aquí.

## Aceptación TDD

1. El parser enlaza imagen/nodos con el UUID y hostname esperados; valida PNG,
   Base64 canónico, fase, estados, viewport, bytes y tamaño JSON agregado, y
   rechaza URL, HTML, cookies, headers y campos desconocidos.
2. Tests del runner verifican captura inicial en el contexto público, omisión
   segura ante artefacto incompleto, cierre de sesión/navegador en éxito y
   error, respuesta dentro de cuota y ausencia de evidencia fuera del campo
   allowlisted.
3. Chromium real recorre el fixture TLS por el proxy sintético y devuelve una
   imagen PNG validada; los canaries de texto de página no salen del artefacto
   semántico. Sin Internet.
4. Runtime valida/transporta la respuesta completa acotada y los tests
   comprueban que el artefacto no se añade al run ni a los diagnósticos.
5. Suite Worker, typecheck, lint, build, Sonar local y documentación humana
   pasan. Sin dependencia nueva, push ni deploy en este incremento.
