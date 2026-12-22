import { ACCESSIBILITY_LAMINA_COPY, ACCESSIBILITY_TECHNICAL_COPY } from "../../copy/accessibility-copy.js";
import { ResponsiveTable } from "../../ui/responsive-table.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { AccessibilityModel } from "./accessibility-presenter.js";

const COLUMNS = Object.entries(ACCESSIBILITY_TECHNICAL_COPY.columns).map(([key, label]) => ({ key, label }));

/** Detalle técnico cerrado: versiones de la medición y valores por perfil, en registro técnico y sin nombres del contrato. */
export function AccessibilityTechnical({ technical }: { technical: AccessibilityModel["technical"] }) {
  return (
    <TechnicalDetails summary={ACCESSIBILITY_LAMINA_COPY.technicalSummary}>
      {technical.map((profile) => (
        <div key={profile.profile} className="ds-accessibility__technical-profile">
          <p className="ds-accessibility__technical-head">
            <b>{ACCESSIBILITY_LAMINA_COPY.profiles[profile.profile]}</b>
            {profile.fields.map(({ label, value }) => ` · ${label}: ${value}`).join("")}
          </p>
          <ResponsiveTable
            caption={`${ACCESSIBILITY_TECHNICAL_COPY.tableCaption} (${ACCESSIBILITY_LAMINA_COPY.profiles[profile.profile]})`}
            columns={COLUMNS}
            rows={profile.checks.map(({ code, ...cells }) => ({ id: code, cells }))}
          />
        </div>
      ))}
    </TechnicalDetails>
  );
}
