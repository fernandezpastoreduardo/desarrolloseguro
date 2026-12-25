/**
 * Opción equivalente cuando no hay rechazo en ninguna capa (decisión del usuario, 2026-12-25; dictamen 46): «Solo técnicas» o
 * «Solo funcionales» dentro de un aviso de cookies. Aquí se localiza el botón y se lee si el aviso explica qué excluye. Nunca
 * se trata como un rechazo.
 */
import type { Page } from "playwright";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { ONLY_FUNCTIONAL_NAMES, ONLY_TECHNICAL_NAMES } from "./public-audit-v2-consent-only-necessary.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-locator.js";

export type PublicAuditV2EquivalentOptionKind = "technical_only" | "functional_only";
export type PublicAuditV2ExclusionsExplained = "yes" | "no" | "undetermined";
export const PUBLIC_AUDIT_V2_EQUIVALENT_LABEL_CHARS = 128;
export const PUBLIC_AUDIT_V2_EQUIVALENT_EXPLANATION_CHARS = 300;

const set = (names: ReadonlyArray<string>): ReadonlySet<string> => new Set(names.map(normalizePublicAuditV2ControlName));
const TECHNICAL = set(ONLY_TECHNICAL_NAMES);
const FUNCTIONAL = set(ONLY_FUNCTIONAL_NAMES);

type Node = PublicAuditConsentUiCaptureV1["nodes"][number];

export function equivalentOptionKindOf(node: Node): PublicAuditV2EquivalentOptionKind | null {
  if (node.role !== "button" && node.role !== "link") return null;
  const name = normalizePublicAuditV2ControlName(node.text);
  if (TECHNICAL.has(name)) return "technical_only";
  return FUNCTIONAL.has(name) ? "functional_only" : null;
}

export type EquivalentOptionCandidate = {
  nodeIndex: number;
  role: "button" | "link";
  label: string;
  kind: PublicAuditV2EquivalentOptionKind;
};

/** Un único botón de la clase preferida (técnicas antes que funcionales); con dos iguales no se pulsa ninguno. */
export function locateEquivalentOption(nodes: PublicAuditConsentUiCaptureV1["nodes"]): EquivalentOptionCandidate | null {
  for (const kind of ["technical_only", "functional_only"] as const) {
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
