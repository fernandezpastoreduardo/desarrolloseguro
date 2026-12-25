import {
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
  PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1,
} from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { formatAuditDate } from "./public-audit-report-copy.js";

/**
 * Fecha y condiciones de la medición de navegador. El texto aprobado de `conditions` describe solo la observación
 * pasiva de antes de elegir (niega haber tocado el aviso), así que no acompaña a otra fase. El descargo legal (`disclaimer`) solo se
 * muestra junto a un hallazgo legal.
 */
export function MeasurementNotes({ observedAt, disclaimer, conditions }: { observedAt: string | null; disclaimer: boolean; conditions: boolean }) {
  return (
    <div className="ds-audit-report__measurement">
      <p>
        {observedAt === null
          ? "Fecha de observación no disponible."
          : <><strong>Fecha de observación:</strong> {formatAuditDate(observedAt)} UTC.</>}
      </p>
      {conditions && <p><strong>Condiciones de medición:</strong> {PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1}</p>}
      {disclaimer && <p>{PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1}</p>}
    </div>
  );
}
