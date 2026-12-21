/**
 * Localiza y lee UNA página de política de cookies (CP2 de la spec public-audit-v2-cookie-policy-evidence).
 *
 * Compone el selector puro de enlaces con el lector de página. Devuelve el contenido de la página o un motivo
 * cerrado, junto con la selección que lo originó para que el informe pueda anotar desempates y otros candidatos.
 * La conexión con las declaraciones (CP1) y con la observación pasiva corresponde a CP3.
 */
import { RECOGNIZED_COOKIE_POLICY_CMPS } from "./public-audit-v2-cookie-policy-cmp-registry.js";
import {
  selectCookiePolicyLink,
} from "./public-audit-v2-cookie-policy-link-selector.js";
import type {
  PolicyLinkSelection,
  PolicyPageLink,
} from "./public-audit-v2-cookie-policy-link-selector.js";
import {
  readCookiePolicyPage,
} from "./public-audit-v2-cookie-policy-page-reader.js";
import type {
  CookiePolicyPageRead,
  CookiePolicyPageReaderDependencies,
} from "./public-audit-v2-cookie-policy-page-reader.js";
import type { CookiePolicyNotReadReason } from "./public-audit-v2-cookie-policy-page-port.js";

export type CookiePolicyDependencies = Omit<CookiePolicyPageReaderDependencies, "allowedHostnames">;

export type CookiePolicyLocatorInput = {
  /** Nombre de host del sitio auditado. */
  readonly siteHostname: string;
  readonly links: readonly PolicyPageLink[];
};

export type SelectedPolicyLink = Extract<PolicyLinkSelection, { status: "selected" }>;

export type CookiePolicyLocation =
  | { readonly status: "read"; readonly selection: SelectedPolicyLink; readonly page: CookiePolicyPageRead }
  | {
      readonly status: "not_read";
      /** `not_found` cuando el selector no encontró ningún enlace candidato. */
      readonly reason: CookiePolicyNotReadReason;
      readonly selection: PolicyLinkSelection;
    };

/**
 * Selecciona el enlace de política y lee esa única página. Los hosts permitidos son el del sitio y el de los
 * CMP reconocidos recibidos por parámetro. Sin candidatos no se prueba ninguna ruta habitual.
 */
export async function locateAndReadCookiePolicy(
  input: CookiePolicyLocatorInput,
  dependencies: CookiePolicyDependencies,
): Promise<CookiePolicyLocation> {
  const selection = selectCookiePolicyLink({
    siteHostname: input.siteHostname,
    recognizedCmps: RECOGNIZED_COOKIE_POLICY_CMPS,
    links: input.links,
  });
  if (selection.status === "none") {
    return { status: "not_read", reason: "not_found", selection };
  }

  const allowedHostnames = new Set<string>([
    input.siteHostname.toLowerCase(),
    ...RECOGNIZED_COOKIE_POLICY_CMPS.map((cmp) => cmp.hostname),
  ]);
  const result = await readCookiePolicyPage(selection.url, { ...dependencies, allowedHostnames });
  if (result.status === "not_read") {
    return { status: "not_read", reason: result.reason, selection };
  }
  return { status: "read", selection, page: result.page };
}
