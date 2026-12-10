# Integración local Chromium del puente de captura v1

## Alcance

Verificar en laboratorio que el transporte Unix del puente, el adaptador de sesión y el driver real de Chromium funcionan juntos frente a una página HTTPS sintética. El test ejecuta dos escenarios secuenciales con el mismo `analysisId`: rechazo en un contexto y, después, aceptación, recarga, retirada y recarga en un contexto nuevo.

## Límites

- La página, el certificado, el proxy y el socket se crean localmente durante la prueba. No se navega a Internet ni se invoca OpenAI/Luna.
- Las decisiones de interfaz simulan una respuesta acotada del intérprete: solo eligen controles visibles existentes por rol y etiqueta exacta.
- Chromium usa el proxy local del fixture y omite la validación del certificado efímero únicamente en este test.
- El test no acredita DNS público, SSRF de producción, captura completa de red, persistencia, scoring ni despliegue. Es una prueba de integración del recorrido de consentimiento y del puente.
- No se ejecutan altas, pagos, envíos ni acciones destructivas; la página solo modifica una clave sintética de `localStorage`.

## Criterios de aceptación

1. El servidor del puente y cada cliente comparten el `analysisId`; el escenario `reject` se completa antes de `accept_withdraw`.
2. Cada escenario abre y cierra su propio driver Chromium.
3. El primer escenario observa y aplica solo «Rechazar opcionales»; el segundo observa el estado previo, acepta, recarga, retira y vuelve a recargar.
4. Después de la retirada y recarga, el estado sintético de almacenamiento y el control visible vuelven al estado inicial.
5. El cliente recibe únicamente la proyección allowlisted de interfaz e imagen, sin navegación completa, dominio ni valor sensible sintético.
6. La cuota binaria compartida aumenta en ambos escenarios; limpieza final cierra navegadores, servidor, proxy, HTTPS y socket.
7. El test puede ejecutarse de forma aislada con dependencias ya presentes y no realiza llamadas externas.
