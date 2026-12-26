import {
  classifyBeforeChoiceConnectionV1,
  type PublicAuditConnectionClassV1,
} from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import {
  isUnprotectedRecaptchaV1,
  type PublicAuditPublishedBeforeChoiceRowV1,
} from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import * as copy from "../../copy/before-choice-connections-copy.js";
import { ReportBlock } from "../../ui/report-block.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectSingleScore } from "./security-dimension-model.js";

export type BeforeChoiceConnectionsModel = {
  findings: string[];
  /** No restan porque no se pudo guardar la evidencia. */
  unstored: boolean;
  /** Hechos observados y recursos, plegados y sin contador. */
  observed: string[];
};

export function selectBeforeChoiceConnections(report: PublicAuditReport): BeforeChoiceConnectionsModel | null {
  if (report.policyVersion !== "public-audit-published-report-v2" || report.beforeChoiceConnections === undefined) return null;
  const { loads } = report.beforeChoiceConnections;
  const findings = new Set<string>();
  const observed = new Set<string>();
  // «Sin nada que proteger» solo se afirma si así fue en las dos cargas.
  const unprotected = loads.length === 2 && loads.every(isUnprotectedRecaptchaV1);
  // No se puede decir que no se observara identificador si en alguna carga lo hubo.
  const identified = loads.some(({ rows, recaptcha }) => recaptcha !== undefined && (recaptcha.persistentCookie ||
    recaptcha.storedIdentifier === true || rows.some((row) => row.service === "recaptcha" && row.identifiers.length > 0)));
  for (const { rows, stored, recaptcha } of loads) {
    for (const row of rows) {
      // Clarity tiene su bloque propio.
      if (row.providerId === "microsoft-clarity") continue;
      const kind = classifyBeforeChoiceConnectionV1(row, row.purpose);
      if (kind.kind === "finding_a") findings.add(findingText(row));
      else observed.add(observedText(row, kind.kind === "observed_fact" ? kind.reason : null));
    }
    for (const entry of stored) findings.add(copy.stored(entry.provider, entry.purpose));
    if (recaptcha !== undefined) {
      if (unprotected) findings.add(copy.recaptchaUnprotected(recaptcha.persistentCookie));
      else if (recaptcha.protectedAction === "present") observed.add(copy.RECAPTCHA_PROTECTED);
      else if (recaptcha.protectedAction === "unknown") observed.add(copy.RECAPTCHA_UNKNOWN);
      else observed.add(identified ? copy.RECAPTCHA_NOT_CONFIRMED : copy.RECAPTCHA_WITHOUT_IDENTIFIER);
    }
  }
  for (const text of sendingTraitTexts(loads)) findings.add(text);
  const unstored = selectSingleScore(report)?.controls.some(({ controlId, observation }) =>
    (controlId === "P6" || controlId === "P7") && observation === "evidence_not_stored") === true;
  return findings.size === 0 && observed.size === 0 ? null : { findings: [...findings], unstored, observed: [...observed] };
}

/** Por destinatario con hallazgo en las dos cargas: solo lo que consta en todas sus filas. */
function sendingTraitTexts(loads: readonly { rows: readonly PublicAuditPublishedBeforeChoiceRowV1[] }[]): string[] {
  if (loads.length !== 2) return [];
  const perLoad = loads.map(({ rows }) => rows.filter((row) => row.party === "third" && row.providerId !== "microsoft-clarity" &&
    classifyBeforeChoiceConnectionV1(row, row.purpose).kind === "finding_a"));
  const recipientOf = (row: PublicAuditPublishedBeforeChoiceRowV1) => row.provider ?? row.hostname;
  return [...new Set(perLoad[0]!.map(recipientOf))].flatMap((recipient) => {
    const own = perLoad.map((rows) => rows.filter((row) => recipientOf(row) === recipient));
    if (own.some((rows) => rows.length === 0)) return [];
    const all = own.flat();
    const cookieless = all.every((row) => row.cookieless === true);
    const notPersisted = all.every((row) => row.notPersisted === true);
    return cookieless || notPersisted
      ? [copy.sendingTraits(recipient, all.some(({ outcome }) => outcome === "completed"), cookieless, notPersisted)] : [];
  });
}

function findingText(row: PublicAuditPublishedBeforeChoiceRowV1): string {
  const recipient = row.provider ?? row.hostname;
  if (row.party === "own") return row.outcome === "completed" ? copy.OWN_MEASUREMENT_SENT : copy.ownMeasurementAttempt(row.outcome === "blocked");
  const content = copy.contentList([...row.identifiers, ...row.data]);
  if (row.outcome === "blocked") return copy.blockedAttempt(recipient, content);
  return row.outcome === "completed" ? copy.sent(recipient, row.data.length > 0) : copy.failedAttempt(recipient, content);
}

function observedText(row: PublicAuditPublishedBeforeChoiceRowV1, reason: Extract<PublicAuditConnectionClassV1, { kind: "observed_fact" }>["reason"] | null): string {
  const text = row.measurement === "anonymous" ? copy.ANONYMOUS_MEASUREMENT
    : reason === null ? copy.RESOURCE_WITHOUT_DATA
    : copy.OBSERVED[reason === "purpose_undetermined" ? undeterminedKey(row) : reason];
  // El literal de la medición anónima va entero, sin prefijo.
  if (row.measurement === "anonymous") return text;
  return `${row.provider ?? row.hostname}: ${text}`;
}

/** A un proveedor que el catálogo sí identifica no se le llama «no identificado». */
function undeterminedKey({ provider, data }: PublicAuditPublishedBeforeChoiceRowV1) {
  const base = provider === null ? "purpose_undetermined" : "purpose_undetermined_identified";
  return data.length === 0 ? `${base}_without_data` as const : base;
}

export function BeforeChoiceConnectionsBlock({ model }: { model: BeforeChoiceConnectionsModel }) {
  return (
    <ReportBlock id="public-audit-before-choice-connections" title={copy.TITLE}>
      {model.unstored ? <p>{copy.EVIDENCE_NOT_STORED}</p> : null}
      {model.findings.map((text) => <p key={text}>{text}</p>)}
      {model.findings.length > 0 ? <p>{copy.PRECEPTS}</p> : null}
      {model.observed.length > 0 ? (
        <details>
          <summary>{copy.OBSERVED_SUMMARY}</summary>
          <ul>{model.observed.map((text) => <li key={text}>{text}</li>)}</ul>
        </details>
      ) : null}
    </ReportBlock>
  );
}
