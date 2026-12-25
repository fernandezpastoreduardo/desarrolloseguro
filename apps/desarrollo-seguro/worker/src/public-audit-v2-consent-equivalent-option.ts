/**
 * Opción equivalente cuando no hay rechazo en ninguna capa (decisión del usuario, 2026-12-25; dictamen 46): «Solo técnicas» o
 * «Solo funcionales» dentro de un aviso de cookies. Aquí se localiza el botón y se lee si el aviso explica qué excluye. Nunca
 * se trata como un rechazo.
 */
import type { Page } from "playwright";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2 as CLICKABLE } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { ONLY_FUNCTIONAL_NAMES, ONLY_TECHNICAL_NAMES } from "./public-audit-v2-consent-only-necessary.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-locator.js";

export type PublicAuditV2EquivalentOptionKind = "necessary_only" | "technical_only" | "functional_only";
export type PublicAuditV2ExclusionsExplained = "yes" | "no" | "undetermined";
export const PUBLIC_AUDIT_V2_EQUIVALENT_LABEL_CHARS = 128;
export const PUBLIC_AUDIT_V2_EQUIVALENT_EXPLANATION_CHARS = 300;

const set = (names: ReadonlyArray<string>): ReadonlySet<string> => new Set(names.map(normalizePublicAuditV2ControlName));
/** De la más restrictiva a la menos: se prueba la mejor alternativa a «Rechazar». */
const NAMES: ReadonlyArray<readonly [PublicAuditV2EquivalentOptionKind, ReadonlySet<string>]> = [
  ["necessary_only", set(CLICKABLE.necessary_only)],
  ["technical_only", set([...ONLY_TECHNICAL_NAMES, ...CLICKABLE.technical_only])],
  ["functional_only", set([...ONLY_FUNCTIONAL_NAMES, ...CLICKABLE.functional_only])],
];

type Node = PublicAuditConsentUiCaptureV1["nodes"][number];

export function equivalentOptionKindOf(node: Node): PublicAuditV2EquivalentOptionKind | null {
  if (node.role !== "button" && node.role !== "link") return null;
  const name = normalizePublicAuditV2ControlName(node.text);
  return NAMES.find(([, names]) => names.has(name))?.[0] ?? null;
}

export type EquivalentOptionCandidate = {
  nodeIndex: number;
  role: "button" | "link";
  label: string;
  kind: PublicAuditV2EquivalentOptionKind;
};

/** Un único botón de la clase preferida (el orden de `NAMES`); con dos iguales no se pulsa ninguno. */
export function locateEquivalentOption(nodes: PublicAuditConsentUiCaptureV1["nodes"]): EquivalentOptionCandidate | null {
  for (const [kind] of NAMES) {
    const found = nodes.flatMap((node, nodeIndex) => equivalentOptionKindOf(node) === kind
      ? [{ nodeIndex, role: node.role as "button" | "link", label: node.text, kind }]
      : []);
    if (found.length > 1) return null;
    if (found[0] !== undefined) return found[0];
  }
  return null;
}

/** Texto del aviso de cookies que contiene el botón; `null` si el botón no está dentro de un aviso. Solo lectura. */
export async function readNoticeTextAround(page: Page, label: string): Promise<string | null> {
  try {
    return await page.evaluate((wanted) => {
      const clean = (text: string): string => text.replace(/\s+/gu, " ").trim().toLowerCase();
      const notice = "dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [id*=cookie i], [class*=cookie i], " +
        "[id*=consent i], [class*=consent i]";
      for (const control of Array.from(document.querySelectorAll("button, a[href], [role=button], input[type=button], input[type=submit]"))) {
        const name = clean((control as HTMLElement).innerText || (control as HTMLInputElement).value || "");
        if (name !== clean(wanted)) continue;
        for (let box = control.parentElement?.closest(notice); box; box = box.parentElement?.closest(notice)) {
          const text = (box as HTMLElement).innerText;
          if (/cookie|galet/iu.test(text) && text.length > name.length + 10) return text.slice(0, 8_000);
        }
      }
      return null;
    }, label);
  } catch {
    return null;
  }
}

const TRACKING = /publicidad|publicitari|anunci|seguimiento|rastre|analític|analytics|tracking|advertis|publicité|suivi|publizitate|jarraipen|marketing|publicidade|seguiment/iu;
/** Frases que afirman de forma expresa que algo queda excluido. */
const EXCLUDED = new RegExp([
  "no se (instalan|instalarán|usan|utilizan|utilizarán|activan|activarán)", "quedan? (excluid|bloquead|desactivad)",
  "se (excluyen|bloquean|desactivan)", "sin (cookies de )?(publicidad|seguimiento|rastreo|anal)",
  "(will not be|are not) (set|used)", "(are|will be) (blocked|excluded|disabled)", "without (advertising|tracking)",
  "sont (exclus|bloqués|désactivés)", "queden (excloses|bloquejades)", "no s['’](instal·len|utilitzen)",
  "não (serão|são) (instalados|utilizados)", "non se (instalan|usan)", "ez dira (instalatuko|erabiliko)",
].join("|"), "iu");

/**
 * `yes`: una frase dice expresamente que el seguimiento o la publicidad quedan excluidos. `no`: el aviso leído no habla de
 * ellos. En el resto de casos, incluido no poder leerlo, `undetermined`.
 */
export function explainedExclusionsOf(noticeText: string | null): {
  exclusionsExplained: PublicAuditV2ExclusionsExplained;
  explanationText: string | null;
} {
  if (noticeText === null) return { exclusionsExplained: "undetermined", explanationText: null };
  const sentences = noticeText.split(/(?<=[.!?])\s+|\n+/u).map((sentence) => sentence.trim());
  const explicit = sentences.find((sentence) => TRACKING.test(sentence) && EXCLUDED.test(sentence));
  if (explicit !== undefined) {
    return { exclusionsExplained: "yes", explanationText: explicit.slice(0, PUBLIC_AUDIT_V2_EQUIVALENT_EXPLANATION_CHARS) };
  }
  return { exclusionsExplained: TRACKING.test(noticeText) ? "undetermined" : "no", explanationText: null };
}

const ONLY_NECESSARY_STATED = new RegExp([
  "(solo|sólo|únicamente|exclusivamente) se (instalan|instalarán|usan|usarán|utilizan|utilizarán|activan|activarán) (las )?(cookies )?(estrictamente |técnicamente )?(necesarias|esenciales|imprescindibles)",
  "(se (rechazan|excluyen|bloquean|desactivan)|no se (instalan|instalarán|usan|utilizan|activan)) (todas )?(las )?(demás |restantes )?cookies (que no sean |no )(estrictamente )?(necesarias|esenciales|imprescindibles)",
  "cookies no (necesarias|esenciales) (quedan?|serán|son) (excluidas|rechazadas|bloqueadas|desactivadas)",
  "only (strictly )?(necessary|essential) cookies (will be|are) (set|used)",
  "(all )?non-(essential|necessary) cookies (will be|are) (rejected|blocked|disabled|excluded)",
].join("|"), "iu");

/** El aviso dice de forma expresa que la opción excluye todo lo que no es necesario (entonces L4 no aplica). */
export function excludesAllNonNecessaryOf(noticeText: string | null): boolean {
  return noticeText !== null && noticeText.split(/(?<=[.!?])\s+|\n+/u).some((sentence) => ONLY_NECESSARY_STATED.test(sentence));
}

/** Una frase de la política que nombra el rótulo del botón y, aparte del rótulo, dice que excluye todo lo no necesario. */
export function policyStatesButtonExcludesAll(policyText: string, buttonLabel: string): boolean {
  const label = buttonLabel.trim().toLowerCase();
  return label !== "" && policyText.split(/(?<=[.!?])\s+|\n+/u).some((sentence) => {
    const lower = sentence.toLowerCase();
    return lower.includes(label) && excludesAllNonNecessaryOf(lower.replaceAll(label, ""));
  });
}

const OPTIONAL = "(analitic|estadistic|publicidad|publicitari|marketing|preferencia|personaliza|opcional|analytics|advertising)";
const NECESSARY = "(necesari|necessari|necessary|essential|esencial|essencial|imprescindible)";
/** Se ejecuta también en la página: patrón sobre texto en minúsculas y sin tildes. */
export const ONLY_NECESSARY_CONTRADICTION_PATTERN = `${NECESSARY}\\w*( cookies)?[^.!?]{0,60}(?<!\\bno )(?<!\\bni )\\b(incluye[ns]?|incluid[ao]s|engloban?|inclouen|include[sd]?)\\b[^.!?]{0,80}${OPTIONAL}`;
