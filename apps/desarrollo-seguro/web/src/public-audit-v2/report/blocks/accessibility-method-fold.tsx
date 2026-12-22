import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { ACCESSIBILITY_D18_APPROVED_COPY } from "../../copy/accessibility-copy.js";
import { TechnicalDetails } from "../../ui/technical-details.js";

/**
 * Plegable nativo, cerrado y accesible por teclado (A11): desarrollo del método con las seis comprobaciones y su
 * criterio WCAG. Lo esencial (texto consolidado, alcance jurídico, alcance de la página, limitaciones, revisión) queda
 * fuera, siempre visible. Ningún literal del dictamen n.º 9 se parte: los que no admiten reparto van enteros a la vista.
 */
export function AccessibilityMethodFold() {
  const copy = ACCESSIBILITY_D18_APPROVED_COPY;
  return (
    <TechnicalDetails summary={copy.methodFoldTitle}>
      <ul className="ds-accessibility__method-list">
        {PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.map((code) => (
          <li key={code} data-method-check={code}>
            {copy.checkNames[code]} <span className="ds-accessibility__refs">{copy.checkCriteria[code]}</span>
          </li>
        ))}
      </ul>
    </TechnicalDetails>
  );
}
