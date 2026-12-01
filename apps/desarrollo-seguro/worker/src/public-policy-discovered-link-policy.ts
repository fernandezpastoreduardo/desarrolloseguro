import { normalizeHostname } from "@desarrolloseguro/core";
import type { PublicPolicyLink } from "./public-policy-link-extractor.js";

export function isSafeDiscoveredLink(link: unknown): link is PublicPolicyLink {
  try {
    if (typeof link !== "object" || link === null || Array.isArray(link) ||
        Object.getPrototypeOf(link) !== Object.prototype ||
        Reflect.ownKeys(link).some((key) => !["hostname", "path", "kind", "href", "anchorText", "documentRole"].includes(String(key))) ||
        Reflect.ownKeys(link).length < 3 || Reflect.ownKeys(link).length > 6 ||
        !Object.hasOwn(link, "hostname") || !Object.hasOwn(link, "path") ||
        !Object.hasOwn(link, "kind")) return false;
    const candidate = link as Record<string, unknown>;
    const hostname = normalizeHostname(candidate.hostname);
    return hostname === candidate.hostname &&
      typeof candidate.path === "string" &&
      candidate.path.startsWith("/") &&
      candidate.path.length <= 512 &&
      !containsUnsafePathCharacter(candidate.path) &&
      typeof candidate.kind === "string" &&
      ["privacy", "cookies", "terms", "legal"].includes(candidate.kind) &&
      (candidate.documentRole === undefined || candidate.documentRole === "audited_site_policy" || candidate.documentRole === "provider_document") &&
      (candidate.href === undefined || candidate.href === `https://${hostname}${candidate.path}`) &&
      (candidate.anchorText === undefined || typeof candidate.anchorText === "string" && candidate.anchorText.length <= 200);
  } catch {
    return false;
  }
}

function containsUnsafePathCharacter(path: string): boolean {
  return Array.from(path).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return character === "?" || character === "#" || character === "\\" ||
      codePoint <= 0x1f || codePoint === 0x7f;
  });
}
