import type { PublicAuditAccessibilityCheckResultV1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import {
  ACCESSIBILITY_APPROVED_COPY,
  ACCESSIBILITY_D18_APPROVED_COPY,
  ACCESSIBILITY_LAMINA_COPY,
} from "../../copy/accessibility-copy.js";

const CHECKS = ACCESSIBILITY_APPROVED_COPY.checks;
const SINGULAR = ACCESSIBILITY_D18_APPROVED_COPY.singular;

export type AccessibilityTile = { key: string; value: string; label: string };

/** Recuento de una incidencia confirmada. Un recuento ausente es un error de entrada: el contrato lo exige (no se rellena). */
function countOf(check: PublicAuditAccessibilityCheckResultV1, key: string): number {
  const value = check.counts?.[key];
  if (value === undefined) throw new Error(`accessibility_count_missing:${check.code}:${key}`);
  return value;
}

function fill(template: string, values: Record<string, number>): string {
  return template.replace(/\{(N|M)\}/gu, (_match, name: string) => String(values[name]));
}

/**
 * Texto publicado de una incidencia confirmada: el literal aprobado del dictamen n.º 9 con su recuento. Con N = 1 se
 * ajusta el singular (A7, dictamen n.º 18); con N distinto de 1 el literal queda intacto.
 */
export function issueText(check: PublicAuditAccessibilityCheckResultV1): string {
  switch (check.code) {
    case "image_text_alternative_missing": {
      const images = countOf(check, "images");
      if (check.variant === "alt_attribute_only") {
        return images === 1 ? SINGULAR.imagesAltOnly : fill(CHECKS.image_text_alternative_missing.textAltOnly, { N: images });
      }
      return images === 1 ? SINGULAR.imagesTextAlternative : fill(CHECKS.image_text_alternative_missing.text, { N: images });
    }
    case "form_field_name_missing": {
      const fields = countOf(check, "fields");
      return fields === 1 ? SINGULAR.formFields : fill(CHECKS.form_field_name_missing.text, { N: fields });
    }
    case "link_or_button_name_missing": {
      const links = countOf(check, "links");
      const buttons = countOf(check, "buttons");
      let text = fill(CHECKS.link_or_button_name_missing.text, { N: links, M: buttons });
      if (links === 1) text = text.replace(`${links} enlaces`, `${links} ${SINGULAR.link}`);
      if (buttons === 1) text = text.replace(`${buttons} botones`, `${buttons} ${SINGULAR.button}`);
      // Concordancia del verbo con el total: «Se ha detectado 1 enlace y 0 botones», «Se han detectado 1 enlace y 1 botón».
      if (links + buttons === 1) text = text.replace(SINGULAR.linksAndButtonsVerbPlural, SINGULAR.linksAndButtonsVerbSingular);
      return text;
    }
    default:
      return CHECKS[check.code].text;
  }
}

function tile(key: string, value: number, plural: string, singular: string): AccessibilityTile {
  return { key, value: String(value), label: value === 1 ? singular : plural };
}

/** Fichas de recuento de una incidencia confirmada (Q6); vacías en las comprobaciones sin recuento. */
export function issueTiles(check: PublicAuditAccessibilityCheckResultV1): AccessibilityTile[] {
  const labels = ACCESSIBILITY_LAMINA_COPY.tiles;
  switch (check.code) {
    case "image_text_alternative_missing":
      return [tile("images", countOf(check, "images"), labels.images, SINGULAR.tileImages)];
    case "form_field_name_missing":
      return [tile("fields", countOf(check, "fields"), labels.fields, SINGULAR.tileFields)];
    case "link_or_button_name_missing":
      return [
        tile("links", countOf(check, "links"), labels.links, SINGULAR.tileLinks),
        tile("buttons", countOf(check, "buttons"), labels.buttons, SINGULAR.tileButtons),
      ];
    default:
      return [];
  }
}

/** «2026-12-22 10:44 UTC» a partir de un instante UTC canónico del contrato (`YYYY-MM-DDTHH:MM:SS.mmmZ`). */
export function formatObservedAt(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}
