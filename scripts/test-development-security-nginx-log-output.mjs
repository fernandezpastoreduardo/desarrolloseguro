// Garantía de salida de nginx sobre la configuración de E2 (sustituye la prueba heredada de nodo/U1, que arrancaba
// su propia configuración sin la tubería de E2 y no respondía). Equivalente y más fuerte: delega en la integración
// real, que arranca nginx con docker/nginx-development-security.conf en un contenedor efímero con el filtro real y
// comprueba que no queda ninguna IP completa en disco ni en el json-file de Docker (stdout/stderr incluidos).
// Requiere un daemon Docker local con la imagen de nginx ya presente.
import { spawnSync } from "node:child_process";

const result = spawnSync(process.execPath, ["--test", "scripts/nginx-error-pipe.integration.mjs"], {
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
