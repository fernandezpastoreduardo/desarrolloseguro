import { CONSENT_NOTICE_ORDER_COPY } from "../../../copy/consent-notice-copy.js";
import { KEY_POINTS_COPY } from "../../../copy/key-points-copy.js";
import type { PublicAuditReport } from "../../report-block.js";
import { BROWSER_STATE_CATEGORY_LABELS } from "../browser-state-presenter.js";
import { browserProviderName } from "../browser-state-provider-names.js";
import type { KeyFact } from "./key-fact.js";

/** (c) Peticiones a terceros antes de elegir. Solo se nombran proveedores del catálogo curado. */
export function selectThirdPartyFact(report: PublicAuditReport): KeyFact | null {
  if (!("evidence" in report)) return null;
  const rows = report.evidence.flatMap((row) => row.type === "third_party_request" && row.phase === "before_consent" ? [row] : []);
  if (rows.length === 0) return null;
  const curated = rows.flatMap(({ recognition }) =>
    recognition?.origin === "curated" && recognition.providerId !== null
      ? [{ name: browserProviderName(recognition.providerId), category: BROWSER_STATE_CATEGORY_LABELS[recognition.category].toLowerCase() }]
      : []);
  const sentences = [KEY_POINTS_COPY.thirdParty(rows.length, rows.some(({ outcome }) => outcome !== "completed"))];
  if (curated.length > 0) {
    sentences.push(KEY_POINTS_COPY.identifiedProviders(
      curated.length, unique(curated.map(({ name }) => name)), unique(curated.map(({ category }) => category)), curated.length < rows.length,
    ));
  }
  const order = "consentNotice" in report ? report.consentNotice?.trackingOrder : undefined;
  if (order === "no_tracking_cookies") sentences.push(CONSENT_NOTICE_ORDER_COPY.no_tracking_cookies!);
  return { id: "third-party-requests", pictogram: "request", tag: null, title: null, sentences };
}

const unique = (values: readonly string[]) => [...new Set(values)];
