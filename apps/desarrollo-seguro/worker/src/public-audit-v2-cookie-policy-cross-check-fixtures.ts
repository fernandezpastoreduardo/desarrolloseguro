/**
 * Fixtures del cruce CP4. Las páginas cubren los cuatro formatos de R4 y R5 (tabla HTML, declaración de CMP, lista
 * y texto libre) y los casos negativos de las reglas R2, R3 y decisión 4. El catálogo sintético evita depender de
 * la lista curada real en las pruebas de reglas.
 */
import type { PrivacyTrackerCookieClassification } from "./privacy-tracker-catalog-types.js";
import type { CookiePolicyCrossCheckRecognizer } from "./public-audit-v2-cookie-policy-cross-check.js";
import type { PreChoiceCookieObservation } from "./public-audit-v2-cookie-policy-cross-check-types.js";

export const SITE_HOSTNAME = "tienda.example.es";

/** Texto que no debe aparecer nunca en la salida del cruce (R9 y criterio 13). */
export const POLICY_MARKER_TEXT = "TEXTO-PRIVADO-MARCADOR-7731";

/** Tabla HTML con columnas Nombre/Finalidad (R4). Incluye una celda multicategoría que no cuenta. */
export const TABLE_POLICY_HTML = `<!DOCTYPE html><html><body>
<h1>Política de cookies</h1>
<table>
<tr><th>Nombre</th><th>Finalidad</th></tr>
<tr><td>_ga</td><td>Analítica</td></tr>
<tr><td>_fbp</td><td>Publicidad</td></tr>
<tr><td>sesion_tienda</td><td>Técnica</td></tr>
<tr><td>_multi</td><td>Analítica y publicidad</td></tr>
</table>
</body></html>`;

/** Declaración de CMP reconocido: tabla con columnas Cookie/Categoría (R5). */
export const CMP_POLICY_HTML = `<!DOCTYPE html><html><body>
<div class="cmp-declaration">
<table>
<tr><th>Cookie</th><th>Categoría</th></tr>
<tr><td>_pk_id</td><td>Seguimiento</td></tr>
<tr><td>cmp_consent</td><td>Necesaria</td></tr>
</table>
</div>
</body></html>`;

/** Lista con encabezados de una sola categoría y un encabezado multicategoría (R3). */
export const LIST_POLICY_HTML = `<!DOCTYPE html><html><body>
<h2>Analítica</h2>
<ul><li>_ga_lista</li></ul>
<h2>Técnicas</h2>
<ul><li>sesion_tienda</li></ul>
<h2>Analítica y publicidad</h2>
<ul><li>_multi_lista</li></ul>
<h2>Redes sociales</h2>
<ul><li>_so</li></ul>
</body></html>`;

/** Texto libre con encabezados de categoría en párrafos y el marcador de texto privado. */
export const FREE_TEXT_POLICY_HTML = `<!DOCTYPE html><html><body>
<p>Seguimiento</p>
<p>_pk_track</p>
<p>${POLICY_MARKER_TEXT} Esta frase no declara nombres.</p>
<p>Mapas de calor</p>
<p>hotjar_rec</p>
</body></html>`;

/** Política sin declaraciones válidas: solo texto y encabezados sin categoría de R1. */
export const EMPTY_DECLARATIONS_POLICY_HTML = `<!DOCTYPE html><html><body>
<h2>Información general</h2>
<p>Usamos cookies para mejorar el servicio.</p>
</body></html>`;

/** Catálogo sintético: cuatro proveedores ficticios con un nombre de cookie cada uno. */
const SYNTHETIC_MATCHES: ReadonlyMap<string, { providerId: string; provider: string; category: "analytics" | "advertising" | "heatmap" | "social" }> =
  new Map([
    ["_an", { providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics" }],
    ["_sad", { providerId: "synthetic-ads", provider: "Synthetic Ads", category: "advertising" }],
    ["_hm", { providerId: "synthetic-heatmap", provider: "Synthetic Heatmap", category: "heatmap" }],
    ["_so", { providerId: "synthetic-social", provider: "Synthetic Social", category: "social" }],
  ]);

export const SYNTHETIC_RECOGNIZER: CookiePolicyCrossCheckRecognizer = {
  classifyTrackerCookie(cookieName: unknown): PrivacyTrackerCookieClassification {
    const entry = typeof cookieName === "string" ? SYNTHETIC_MATCHES.get(cookieName) : undefined;
    if (entry === undefined) {
      return { recognized: false, providerId: null, provider: null, category: null, basis: null };
    }
    return { recognized: true, ...entry, basis: "provider_domain" };
  },
};

/** Observaciones de la primera carga limpia que usan los escenarios sintéticos. */
export const SYNTHETIC_OBSERVATIONS: readonly PreChoiceCookieObservation[] = [
  { name: "_an", domain: ".analitica.example" },
  { name: "_sad", domain: ".anuncios.example" },
  { name: "_hm", domain: ".mapas.example" },
  { name: "_so", domain: ".social.example" },
  { name: "_sin_declarar", domain: ".tercero.example" },
];
