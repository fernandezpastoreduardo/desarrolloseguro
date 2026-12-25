/**
 * Lo que la configuración del CMP cargada por la web da por aceptado tras el clic en el botón sustituto (dictamen 48,
 * spec `public-audit-v2-single-score.md` §11.1). Lista cerrada: Cookiebot, CookieYes y OneTrust. Ante cualquier otra
 * forma devuelve `null`: no se sabe.
 */
export type PublicAuditV2CmpScope = "all_non_necessary" | "includes_optional";

/** Se serializa hacia la página: no puede usar nada de fuera de su cuerpo. */
export function readCmpConsentScope(): PublicAuditV2CmpScope | null {
  const page = globalThis as unknown as {
    Cookiebot?: { consent?: Record<string, unknown> };
    getCkyConsent?: () => { categories?: Record<string, unknown> };
    OnetrustActiveGroups?: unknown;
    OneTrust?: { GetDomainData?: () => { Groups?: Array<Record<string, unknown>> } };
  };
  /** Categorías opcionales ya identificadas: alguna aceptada, o todas denegadas. */
  const scopeOf = (optional: unknown[]): PublicAuditV2CmpScope | null => {
    if (optional.length === 0 || optional.some((value) => typeof value !== "boolean")) return null;
    return optional.includes(true) ? "includes_optional" : "all_non_necessary";
  };
  const cookiebot = page.Cookiebot?.consent;
  if (cookiebot !== undefined) {
    return scopeOf([cookiebot.preferences, cookiebot.statistics, cookiebot.marketing]);
  }
  if (typeof page.getCkyConsent === "function") {
    const categories = page.getCkyConsent()?.categories ?? {};
    return scopeOf(Object.keys(categories).filter((name) => name !== "necessary").map((name) => categories[name]));
  }
  const active = page.OnetrustActiveGroups;
  const groups = page.OneTrust?.GetDomainData?.().Groups;
  if (typeof active !== "string" || groups === undefined) return null;
  const accepted = new Set(active.split(",").filter((id) => id !== ""));
  return scopeOf(groups.filter((group) => group.Status !== "always active")
    .map((group) => accepted.has(String(group.OptanonGroupId ?? group.CustomGroupId))));
}

/** Qué CMP de la lista cerrada está en la página. Se serializa hacia ella: no puede usar nada de fuera de su cuerpo. */
export function readCmpName(): "cookiebot" | "cookieyes" | "onetrust" | null {
  const page = globalThis as unknown as Record<string, unknown>;
  if (page.Cookiebot !== undefined) return "cookiebot";
  if (typeof page.getCkyConsent === "function") return "cookieyes";
  return page.OneTrust !== undefined || page.OnetrustActiveGroups !== undefined ? "onetrust" : null;
}
