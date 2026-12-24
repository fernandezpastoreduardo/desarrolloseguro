/** Flag de Chromium que acepta el certificado autofirmado del fixture de laboratorio. Solo lo usan imágenes de laboratorio. */
export const LAB_FIXTURE_TRUST_FLAG = "--ignore-certificate-errors";

/**
 * Envuelve `launch` de un BrowserType de Playwright para que cada lanzamiento añada el flag del fixture.
 * El navegador V2 ejecuta el entrypoint del producto, que no pasa por el envoltorio V1 del laboratorio; por eso
 * la imagen de laboratorio carga este módulo con NODE_OPTIONS=--import antes de cualquier entrypoint.
 */
export function trustFixtureCertificate(browserType) {
  const launch = browserType.launch.bind(browserType);
  browserType.launch = (options = {}) => launch({
    ...options,
    args: [...(options.args ?? []), LAB_FIXTURE_TRUST_FLAG],
  });
  return browserType;
}
