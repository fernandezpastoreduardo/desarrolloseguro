import type { ReactNode } from "react";
import { httpsUrlOrUndefined } from "../public-navigation/public-links.js";

/**
 * Enlace externo para URLs procedentes del informe. Si la URL no es https, muestra solo el texto:
 * nunca se genera un `href` no seguro.
 */
export function ExternalLink({ url, children }: { url: string | null | undefined; children: ReactNode }) {
  const href = httpsUrlOrUndefined(url);
  if (href === undefined) return <>{children}</>;
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
