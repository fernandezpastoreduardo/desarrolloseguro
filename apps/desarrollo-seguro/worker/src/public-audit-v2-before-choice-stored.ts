/**
 * Lo que la página deja antes de elegir y no es una petición (control P7): cookies persistentes de medición o publicidad
 * reconocidas por nombre y reCAPTCHA con lo que habría de proteger en la vista analizada (decisión del usuario,
 * 2026-12-25). Ningún valor sale de aquí.
 */
import type { Page } from "playwright";
import type {
  PublicAuditBeforeChoiceRecaptchaV1,
  PublicAuditBeforeChoiceStoredV1,
} from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import { PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";
import { MIN_IDENTIFIER_VALUE_LENGTH } from "./public-audit-v2-identifier-fingerprints.js";
import type { PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

export type PublicAuditV2BeforeChoiceStored = {
  stored: PublicAuditBeforeChoiceStoredV1[];
  recaptcha?: PublicAuditBeforeChoiceRecaptchaV1;
};

type CookieFact = { name: string; domain: string; value: string; expires: number };

export async function readBeforeChoiceStored(input: {
  page: Page;
  cookies: readonly CookieFact[];
  siteHostname: string;
  classifier: PublicAuditTrackerCatalogV2["classifier"];
  recaptchaLoaded: boolean;
}): Promise<PublicAuditV2BeforeChoiceStored> {
  const stored = new Map<string, PublicAuditBeforeChoiceStoredV1>();
  for (const { name, domain, value, expires } of input.cookies) {
    if (expires <= 0 || value.length < MIN_IDENTIFIER_VALUE_LENGTH) continue;
    const found = input.classifier.classifyTrackerCookie(name, domain.replace(/^\./u, ""), input.siteHostname);
    if (!found.recognized || found.providerId === null) continue;
    if (found.category !== "analytics" && found.category !== "advertising") continue;
    const provider = PRIVACY_TRACKER_CURATED_V1.find((entry) => entry.providerId === found.providerId)?.provider;
    if (provider !== undefined) {
      stored.set(found.providerId, { providerId: found.providerId, provider, purpose: found.category });
    }
  }
  return {
    stored: [...stored.values()],
    ...(input.recaptchaLoaded ? { recaptcha: {
      persistentCookie: input.cookies.some(({ name, expires }) => name === "_GRECAPTCHA" && expires > 0),
      protectedAction: await protectedActionIn(input.page),
    } } : {}),
  };
}

/** Formularios y campos ya presentes al terminar la carga, dentro y fuera de `<form>`, en todos los marcos. */
async function protectedActionIn(page: Page): Promise<"present" | "absent" | "unknown"> {
  let unknown = false;
  for (const frame of page.frames()) {
    // El propio marco de reCAPTCHA no es algo que proteger.
    if (/\/recaptcha\//u.test(frame.url())) continue;
    try {
      const present = await frame.evaluate(() => {
        const selector = "form, input:not([type=hidden]), textarea:not(.g-recaptcha-response), select, " +
          "[contenteditable=''], [contenteditable='true']";
        const roots: (Document | ShadowRoot)[] = [document];
        for (let index = 0; index < roots.length; index += 1) {
          if (roots[index]!.querySelector(selector) !== null) return true;
          for (const element of roots[index]!.querySelectorAll("*")) {
            if (element.shadowRoot !== null) roots.push(element.shadowRoot);
          }
        }
        return false;
      });
      if (present) return "present";
    } catch {
      // Marco que no se pudo leer: no se afirma la ausencia.
      unknown = true;
    }
  }
  return unknown ? "unknown" : "absent";
}
