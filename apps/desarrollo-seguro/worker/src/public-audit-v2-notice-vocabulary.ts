import { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES } from "./public-audit-v2-consent-reject-vocabulary.js";
import { collapseCapturedWhitespace } from "./public-audit-v2-captured-text.js";
import { ACCEPT_TRANSLATIONS, CONFIGURE_TRANSLATIONS } from "./public-audit-v2-consent-translations.js";

/**
 * Vocabulario del detector negativo de aviso (V2, T1). El de rechazo se reutiliza del localizador de rechazo para no
 * duplicar listas; aceptación y configuración son propias de este detector.
 */

export const NOTICE_ACCEPT_CONTROL_NAMES = [
  "Aceptar",
  "Aceptar todo",
  "Aceptar todas",
  "Aceptar cookies",
  "Aceptar todas las cookies",
  "Aceptar y cerrar",
  "Accept",
  "Accept all",
  "Accept all cookies",
  "Accepter",
  "Tout accepter",
  "Akzeptieren",
  "Alle akzeptieren",
  "Accetta",
  "Accetta tutto",
  "Aceitar",
  "Aceitar tudo",
  ...ACCEPT_TRANSLATIONS,
] as const;

export const NOTICE_SETTINGS_CONTROL_NAMES = [
  "Configurar",
  "Configurar cookies",
  "Ajustes",
  "Gestionar cookies",
  "Personalizar",
  "Manage",
  "Manage cookies",
  "Settings",
  "Customize",
  "Personnaliser",
  "Einstellungen",
  "Impostazioni",
  "Configurações",
  ...CONFIGURE_TRANSLATIONS,
] as const;

/** Clases o identificadores que sugieren un aviso de consentimiento en contenedores habituales. */
export const NOTICE_CONSENT_ATTRIBUTE_PATTERN = /cookie|consent|gdpr|rgpd/iu;

/** Texto visible que habla de cookies («galetes» en catalán; gallego y euskera usan «cookie»). */
export const NOTICE_COOKIE_TEXT_PATTERN = /cookie|galet/iu;

export const NOTICE_GENERIC_CONTAINER_TAGS: ReadonlySet<string> = new Set(["dialog", "div", "section", "aside", "form"]);

export const NOTICE_DIALOG_ROLES: ReadonlySet<string> = new Set(["dialog", "alertdialog"]);

export const NOTICE_CONTROL_TAGS: ReadonlySet<string> = new Set(["button", "a"]);

export const NOTICE_CONTROL_ROLES: ReadonlySet<string> = new Set(["button", "link"]);

const TRAILING_NOTICE_PUNCTUATION = ".!:";

/** Normaliza una etiqueta: minúsculas, espacios colapsados y sin puntuación final. */
export function normalizeNoticeLabel(label: string): string {
  return removeTrailingNoticePunctuation(collapseCapturedWhitespace(label)).toLowerCase();
}

/** Quita los signos `.`, `!` y `:` del final. Recorre desde el final: una regex `[.!:]+$` retrocede en cadenas largas. */
function removeTrailingNoticePunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && TRAILING_NOTICE_PUNCTUATION.includes(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

function toNormalizedSet(names: readonly string[]): ReadonlySet<string> {
  return new Set(names.map(normalizeNoticeLabel));
}

export const NOTICE_ACCEPT_LABELS = toNormalizedSet(NOTICE_ACCEPT_CONTROL_NAMES);
export const NOTICE_SETTINGS_LABELS = toNormalizedSet(NOTICE_SETTINGS_CONTROL_NAMES);
export const NOTICE_REJECT_LABELS = toNormalizedSet(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES);
