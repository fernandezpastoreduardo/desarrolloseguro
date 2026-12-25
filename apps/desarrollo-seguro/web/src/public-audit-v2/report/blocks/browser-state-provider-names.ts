/**
 * Nombres comerciales de los proveedores de la curación v1 (worker/src/privacy-tracker-curated-v1.ts).
 * El web no importa código del worker, así que la tabla se mantiene a mano: al cambiar la curación, cambia aquí.
 * Un identificador que no esté en la tabla se muestra tal cual, sin inventar una capitalización.
 */
const PROVIDER_NAMES: ReadonlyMap<string, string> = new Map<string, string>([
  ["google-analytics", "Google Analytics"],
  ["google-tag-manager", "Google Tag Manager"],
  ["google-ads", "Google Ads"],
  ["meta-pixel", "Meta Pixel"],
  ["tiktok-pixel", "TikTok Pixel"],
  ["linkedin-insight", "LinkedIn Insight Tag"],
  ["microsoft-clarity", "Microsoft Clarity"],
  ["matomo-cloud", "Matomo Cloud"],
  ["hubspot", "HubSpot"],
  ["pinterest-tag", "Pinterest Tag"],
  ["criteo", "Criteo"],
  ["taboola", "Taboola"],
  ["outbrain", "Outbrain"],
  ["adobe-analytics", "Adobe Analytics"],
  ["yandex-metrica", "Yandex Metrica"],
  ["permutive", "Permutive"],
  ["marfeel", "Marfeel"],
  ["comscore", "Comscore"],
  ["sensic", "SENSIC"],
  ["metricool", "Metricool"],
  ["cloudflare-web-analytics", "Cloudflare Web Analytics"],
  ["amazon-ads", "Amazon Ads"],
  ["jw-player", "JW Player"],
]);

/** Nombre visible de un proveedor publicado por su identificador; desconocido → el propio identificador. */
export function browserProviderName(providerId: string): string {
  return PROVIDER_NAMES.get(providerId) ?? providerId;
}
