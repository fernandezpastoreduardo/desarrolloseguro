import { PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1 } from "../../legal-texts/approved-legal-texts.js";
import { formatAuditDate } from "../public-audit-report-copy.js";

type MeasurementNotesProps = {
  observedAt: string | null;
  conditions: string;
  /** El descargo solo acompaña a un hallazgo jurídico acreditado. */
  disclaimer: boolean;
};

/** Fecha, condiciones de medición y, si procede, descargo del hecho medido. Los textos jurídicos se pintan literales. */
export function MeasurementNotes({ observedAt, conditions, disclaimer }: MeasurementNotesProps) {
  return (
    <>
      <p className="ds-fact__text">
        {observedAt === null
          ? "Fecha de observación no disponible."
          : <><b>Fecha de observación:</b> {formatAuditDate(observedAt)} UTC.</>}
      </p>
      <p className="ds-fact__text"><b>Condiciones de medición:</b> {conditions}</p>
      {disclaimer ? <p className="ds-fact__text">{PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1}</p> : null}
    </>
  );
}
