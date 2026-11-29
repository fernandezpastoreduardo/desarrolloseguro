# Runner local de SonarQube

## Propósito y alcance

`pnpm quality:sonar` debe completar cobertura y enviar el análisis a la instancia
SonarQube Community local desde el contenedor Alpine arm64 de desarrollo. El error
actual ocurre porque `@sonar/scan` no provisiona un JRE para Alpine arm64. El fix
instala Java 21 headless solo en el target `development` y desactiva el
aprovisionamiento automático de JRE al invocar el scanner, que así usa el runtime
local. No cambia reglas, exclusiones, criterios, dependencias del producto ni la
cobertura generada.

## Límites de privacidad y ejecución

- Mantener la instancia local, con telemetría del servidor desactivada. El código y
  los informes LCOV solo pueden llegar a esa instancia local.
- Añadir `openjdk21-jre-headless` exclusivamente al target `development`; no debe
  entrar en ninguna imagen de producción.
- La instancia Sonar se mantiene local, con telemetría del servidor desactivada.
  El análisis solo transmite código e informes LCOV a `127.0.0.1:9000` según la
  configuración local existente. No se añaden cookies, telemetría ni llamadas a
  terceros durante el análisis.
- El paquete oficial Alpine `openjdk21-jre-headless` está publicado bajo
  GPL-2.0-with-classpath-exception, no tiene coste de licencia y no envía datos.
  Se instala desde los repositorios Alpine al construir la imagen de desarrollo.
  [Ficha oficial del paquete Alpine 3.24 aarch64](https://pkgs.alpinelinux.org/package/v3.24/community/aarch64/openjdk21-jre-headless).
- No se instala una dependencia npm nueva ni se cambia ninguna imagen de producción.
- Leer `SONAR_TOKEN` del archivo local ignorado por Git, pasarlo solo como variable
  de entorno al scanner y no imprimirlo ni incluirlo en argumentos.

## Criterios de aceptación

1. `pnpm quality:sonar` conserva la generación previa de cobertura y finaliza con
   el Quality Gate devuelto por el SonarQube local.
2. El scanner npm arranca sobre Alpine arm64 con Java 21 headless y
   `sonar.scanner.skipJreProvisioning=true`; no intenta provisionar un JRE
   incompatible con musl.
3. Java está presente solo en el target `development`; las imágenes finales de
   producción no contienen Java ni el paquete.
4. La configuración funcional vigente se mantiene: clave `desarrollo-seguro`,
   espera del Quality Gate y los cinco informes LCOV configurados en
   `sonar-project.properties`.
5. Los fallos de Java, token, red/servidor y scanner tienen
   diagnósticos explícitos y código de salida distinto de cero; nunca se convierten
   en éxito ni imprimen secretos.
6. Las pruebas automatizadas verifican detección de Java, manejo del token sin
   argumentos y propagación del código de salida. La ejecución integrada termina
   con un análisis real en el SonarQube local y un Quality Gate visible.
