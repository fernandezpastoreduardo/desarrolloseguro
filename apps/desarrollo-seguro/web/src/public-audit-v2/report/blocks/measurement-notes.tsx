import {
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
  PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1,
} from "../../legal-texts/approved-legal-texts.js";
import { formatAuditDate } from "../public-audit-report-copy.js";

type MeasurementNotesProps = {
  observedAt: string | null;
  /** El descargo solo acompaña a un incumplimiento legal acreditado. */
  disclaimer: boolean;
};

/** Fecha, condiciones de medición y, si procede, descargo del hecho medido. Los textos jurídicos se pintan literales. */
export function MeasurementNotes({ observedAt, disclaimer }: MeasurementNotesProps) {
  return (
    <>
      <p className="ds-fact__text">
        {observedAt === null
          ? "Fecha de observación no disponible."
          : <><b>Fecha de observación:</b> {formatAuditDate(observedAt)} UTC.</>}
      </p>
      <p className="ds-fact__text"><b>Condiciones de medición:</b> {PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1}</p>
      {disclaimer ? <p className="ds-fact__text">{PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1}</p> : null}
    </>
  );
}
