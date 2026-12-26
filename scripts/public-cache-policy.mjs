// Política de Cache-Control de la web estática. Debe coincidir con `docker/nginx-development-security.conf`
// y con `agentic-guidelines/desarrollo-seguro/static-cache-versioning.md`.

export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
export const REVALIDATE_CACHE_CONTROL = "no-cache";
export const NO_STORE_CACHE_CONTROL = "no-store";

// Scripts y hojas de Vite (y la hoja pública `site-<16 hex>.css`) llevan una huella de contenido en el nombre.
const FINGERPRINTED_APP_ASSET = /^\/app\/assets\/.+[.-][A-Za-z0-9_-]{8,}\.(?:js|css)$/iu;
const PUBLIC_SITE_PREFIX = "/desarrollo-seguro/";
// El navegador pide el icono en la raíz del dominio; es un recurso sin huella como los demás.
const ROOT_ICON_PATH = "/favicon.ico";

export function isFingerprintedAssetPath(pathname) {
  return FINGERPRINTED_APP_ASSET.test(pathname);
}

// Devuelve la cabecera para una respuesta 200 según la ruta (sin query ni hash, ya decodificada).
export function publicCacheControl(pathname) {
  if (isFingerprintedAssetPath(pathname)) return IMMUTABLE_CACHE_CONTROL;
  const isPublicResource = pathname === ROOT_ICON_PATH || (pathname.startsWith(PUBLIC_SITE_PREFIX)
    && pathname !== PUBLIC_SITE_PREFIX
    && !pathname.toLowerCase().endsWith(".html"));
  return isPublicResource ? REVALIDATE_CACHE_CONTROL : NO_STORE_CACHE_CONTROL;
}
