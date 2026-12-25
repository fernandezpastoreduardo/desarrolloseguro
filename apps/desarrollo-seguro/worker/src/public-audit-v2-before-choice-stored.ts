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
import { safeName } from "./public-audit-v2-request-content.js";
import { MIN_IDENTIFIER_VALUE_LENGTH } from "./public-audit-v2-identifier-fingerprints.js";
import type { PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

export type PublicAuditV2BeforeChoiceStored = {
  stored: PublicAuditBeforeChoiceStoredV1[];
  recaptcha?: PublicAuditBeforeChoiceRecaptchaV1;
  /** Nombres de cookie y clave que acreditan lo guardado, y cuándo se leyó. Solo va al registro cifrado. */
  trace?: PublicAuditV2BeforeChoiceStoredTrace;
};

export type PublicAuditV2BeforeChoiceStoredTrace = {
  requestedAt: string;
  elapsedMs: number;
  names: { providerId: string; name: string; storage: "cookie" | "localStorage" }[];
};

const MAX_STORAGE_KEYS = 200;
/** Acciones que un formulario o una ventana sin abrir podrían proteger. */
const ACTION_WORDS = "acceder|acceso|iniciar sesi|inicia sesi|entrar|log ?in|sign ?in|sign ?up|regist|crear (?:una )?cuenta|" +
  "\\balta\\b|alta de|suscr|subscri|contact|coment|comprar|pagar|reserv|presupuesto|buscar|search|mi cuenta|my account";

type CookieFact = { name: string; domain: string; value: string; expires: number };

export async function readBeforeChoiceStored(input: {
  page: Page;
  cookies: readonly CookieFact[];
  siteHostname: string;
  classifier: PublicAuditTrackerCatalogV2["classifier"];
  recaptchaLoaded: boolean;
  readAt?: { requestedAt: string; elapsedMs: number };
}): Promise<PublicAuditV2BeforeChoiceStored> {
  const stored = new Map<string, PublicAuditBeforeChoiceStoredV1>();
  const names: PublicAuditV2BeforeChoiceStoredTrace["names"] = [];
  const keep = (found: ReturnType<PublicAuditTrackerCatalogV2["classifier"]["classifyTrackerCookie"]>,
    name: string, storage: "cookie" | "localStorage"): void => {
    if (!found.recognized || found.providerId === null) return;
    if (found.category !== "analytics" && found.category !== "advertising") return;
    const provider = PRIVACY_TRACKER_CURATED_V1.find((entry) => entry.providerId === found.providerId)?.provider;
    if (provider !== undefined) {
      stored.set(found.providerId, { providerId: found.providerId, provider, purpose: found.category });
      if (names.length < 20) names.push({ providerId: found.providerId, name: safeName(name), storage });
    }
  };
  for (const { name, domain, value, expires } of input.cookies) {
    if (expires <= 0 || value.length < MIN_IDENTIFIER_VALUE_LENGTH) continue;
    const found = input.classifier.classifyTrackerCookie(name, domain.replace(/^\./u, ""), input.siteHostname);
    keep(found, name, "cookie");
  }
  // Almacenamiento persistente (decisión (b) del usuario): las mismas reglas por nombre. `sessionStorage` no es
  // persistente y no cuenta.
  const keys = await persistentKeysIn(input.page);
  for (const { key, hostname } of keys) {
    keep(input.classifier.classifyTrackerCookie(key, hostname, input.siteHostname), key, "localStorage");
  }
  return {
    stored: [...stored.values()],
    ...(input.readAt === undefined ? {} : { trace: { ...input.readAt, names } }),
    ...(input.recaptchaLoaded ? { recaptcha: {
      persistentCookie: input.cookies.some(({ name, expires }) => name === "_GRECAPTCHA" && expires > 0),
      protectedAction: await protectedActionIn(input.page),
      ...(keys.some(({ key }) => key === "_grecaptcha") ? { storedIdentifier: true as const } : {}),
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

/**
 * Qué hay que proteger en la vista: campos visibles (dentro o fuera de `<form>`), en todos los marcos visibles. Un
 * botón o enlace visible de acceso, alta, contacto, compra, búsqueda o que abre un diálogo no se ha mirado: `unknown`.
 */
async function protectedActionIn(page: Page): Promise<"present" | "absent" | "unknown"> {
  let unknown = false;
  for (const frame of page.frames()) {
    // El propio marco de reCAPTCHA no es algo que proteger.
    if (/\/recaptcha\//u.test(frame.url())) continue;
    try {
      if (frame !== page.mainFrame() && !(await (await frame.frameElement()).isVisible())) continue;
      const found = await frame.evaluate((actionWords) => {
        const fields = "input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]), " +
          "textarea:not(.g-recaptcha-response), select, [contenteditable=''], [contenteditable='true']";
        const visible = (element: Element): boolean => {
          if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
          const box = element.getBoundingClientRect();
          return box.width > 1 && box.height > 1 && box.right + window.scrollX > 0 && box.bottom + window.scrollY > 0;
        };
        const action = new RegExp(actionWords, "iu");
        let unexplored = false;
        const roots: (Document | ShadowRoot)[] = [document];
        for (let index = 0; index < roots.length; index += 1) {
          if ([...roots[index]!.querySelectorAll(fields)].some(visible)) return "present";
          for (const element of roots[index]!.querySelectorAll("button, a, [role=button], input[type=button], input[type=submit]")) {
            if (!visible(element)) continue;
            const label = `${element.textContent ?? ""} ${element.getAttribute("aria-label") ?? ""} ` +
              `${element.getAttribute("value") ?? ""} ${element.getAttribute("href") ?? ""}`;
            unexplored ||= action.test(label) || element.matches("[aria-haspopup=dialog], [data-toggle=modal], [data-bs-toggle=modal]");
          }
          for (const element of roots[index]!.querySelectorAll("*")) {
            if (element.shadowRoot !== null) roots.push(element.shadowRoot);
          }
        }
        return unexplored ? "unknown" : "absent";
      }, ACTION_WORDS);
      if (found === "present") return "present";
      unknown ||= found === "unknown";
    } catch {
      // Marco que no se pudo leer: no se afirma la ausencia.
      unknown = true;
    }
  }
  return unknown ? "unknown" : "absent";
}
