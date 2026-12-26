import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CONNECTION_FINDING_SENTENCES, CONNECTION_SECURITY_COPY } from "../../copy/connection-security-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { formatAuditDate } from "../public-audit-report-copy.js";
import { CheckRowList } from "./check-row-list.js";
import { buildConnectionSecurityModel } from "./connection-security-presenter.js";
import "./connection-security.scss";

/** Bloque «Seguridad de la conexión»: cuatro comprobaciones en lenguaje llano; códigos y valores en el detalle técnico. */
export function ConnectionSecurityBlock({ report }: { report: PublicAuditPublishedReportV2 }) {
  const model = buildConnectionSecurityModel(report.deterministicMeasurements, report.consentStage?.status === "not_applicable");
  const sentences = [...new Set(report.findings.filter(({ status }) => status === "accredited")
    .flatMap(({ findingCode }) => CONNECTION_FINDING_SENTENCES[findingCode] ?? []))];
  return (
    <ReportBlock
      id={CONNECTION_SECURITY_COPY.id}
      eyebrow={CONNECTION_SECURITY_COPY.eyebrow}
      title={CONNECTION_SECURITY_COPY.title}
      meaning={CONNECTION_SECURITY_COPY.meaning}
      state={model.state}
      pictogram={<Pictogram name="shield" />}
      technical={(
        <TechnicalDetails summary={CONNECTION_SECURITY_COPY.technicalSummary}>
          {model.technicalByPhase.length === 0 && <span>{CONNECTION_SECURITY_COPY.noPublishedMeasurements}</span>}
          {model.technicalByPhase.map((group) => (
            <span className="ds-connection-security__phase" key={group.phase}>
              <b>{group.phase}</b>
              {group.lines.map((line) => (
                <span className="ds-connection-security__line" key={line.id}>
                  {line.notApplicable === null
                    ? <span><b>{line.label}</b>{line.status === "observed" ? " · medido" : " · no se pudo medir"}{line.cause ? ` · ${line.cause}` : ""}</span>
                    : <span><b>{line.label}</b> · {line.notApplicable}</span>}
                  {line.evidence.map((item) => (
                    <span key={item.ref}>{item.description} · {item.provenance} · {formatAuditDate(item.observedAt)} UTC</span>
                  ))}
                </span>
              ))}
            </span>
          ))}
        </TechnicalDetails>
      )}
    >
      <CheckRowList
        label="Comprobaciones de la conexión"
        rows={model.checks.map((check) => ({ id: check.controlId, label: check.label, state: check.state }))}
      />
      {sentences.map((sentence) => <p key={sentence}>{sentence}</p>)}
      {model.measuredAddresses.map((line) => <p className="ds-connection-security__address" key={line}>{line}</p>)}
    </ReportBlock>
  );
}
