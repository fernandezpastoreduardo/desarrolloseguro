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

const MAX_STORAGE_KEYS = 200;

type CookieFact = { name: string; domain: string; value: string; expires: number };

export async function readBeforeChoiceStored(input: {
  page: Page;
  cookies: readonly CookieFact[];
  siteHostname: string;
  classifier: PublicAuditTrackerCatalogV2["classifier"];
  recaptchaLoaded: boolean;
}): Promise<PublicAuditV2BeforeChoiceStored> {
  const stored = new Map<string, PublicAuditBeforeChoiceStoredV1>();
  const keep = (found: ReturnType<PublicAuditTrackerCatalogV2["classifier"]["classifyTrackerCookie"]>): void => {
    if (!found.recognized || found.providerId === null) return;
    if (found.category !== "analytics" && found.category !== "advertising") return;
    const provider = PRIVACY_TRACKER_CURATED_V1.find((entry) => entry.providerId === found.providerId)?.provider;
    if (provider !== undefined) {
      stored.set(found.providerId, { providerId: found.providerId, provider, purpose: found.category });
    }
  };
  for (const { name, domain, value, expires } of input.cookies) {
    if (expires <= 0 || value.length < MIN_IDENTIFIER_VALUE_LENGTH) continue;
    const found = input.classifier.classifyTrackerCookie(name, domain.replace(/^\./u, ""), input.siteHostname);
    keep(found);
  }
  // Almacenamiento persistente (decisión (b) del usuario): las mismas reglas por nombre. `sessionStorage` no es
  // persistente y no cuenta.
  for (const { key, hostname } of await persistentKeysIn(input.page)) {
    keep(input.classifier.classifyTrackerCookie(key, hostname, input.siteHostname));
  }
  return {
    stored: [...stored.values()],
    ...(input.recaptchaLoaded ? { recaptcha: {
      persistentCookie: input.cookies.some(({ name, expires }) => name === "_GRECAPTCHA" && expires > 0),
      protectedAction: await protectedActionIn(input.page),
    } } : {}),
  };
}

/** Claves de `localStorage` de cada marco con un valor que puede identificar. El valor no sale de la página. */
async function persistentKeysIn(page: Page): Promise<{ key: string; hostname: string }[]> {
  const keys: { key: string; hostname: string }[] = [];
  for (const frame of page.frames()) {
    try {
      keys.push(...await frame.evaluate(({ minLength, maxKeys }) => {
        const found: { key: string; hostname: string }[] = [];
        for (let index = 0; index < Math.min(window.localStorage.length, maxKeys); index += 1) {
          const key = window.localStorage.key(index);
          if (key !== null && (window.localStorage.getItem(key)?.trim().length ?? 0) >= minLength) {
            found.push({ key, hostname: window.location.hostname });
          }
        }
        return found;
      }, { minLength: MIN_IDENTIFIER_VALUE_LENGTH, maxKeys: MAX_STORAGE_KEYS }));
    } catch {
      // Marco sin almacenamiento legible: no se afirma que guarde nada, así que no resta.
    }
  }
  return keys;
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
