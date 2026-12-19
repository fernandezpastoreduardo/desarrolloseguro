import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { BrowserStateCategoryIcon } from "./public-audit-report-browser-state-icon.js";
import { MeasurementNotes } from "./public-audit-report-measurement-notes.js";
import {
  buildBrowserStateModel,
  type BrowserStatePhase,
  type BrowserStateCounts,
  type BrowserStateModel,
  type BrowserStateProviderSummary,
} from "./public-audit-report-browser-state-presenter.js";
import "./public-audit-report-browser-state.scss";

export const BROWSER_STATE_SECTION_ID = "public-audit-browser-state";
export const BROWSER_STATE_REJECTED_SECTION_ID = "public-audit-browser-state-rejected";

/** Copy of each phase: the same structure, with the wording of the moment in which the state was observed. */
const SECTION_COPY: Readonly<Record<BrowserStatePhase, {
  id: string; headingId: string; eyebrow: string; heading: string; intro: string;
}>> = {
  before_consent: {
    id: BROWSER_STATE_SECTION_ID,
    headingId: "public-audit-browser-state-heading",
    eyebrow: "Estado observado antes de elegir",
    heading: "Cookies, almacenamiento y terceros antes de elegir",
    intro: "Estos elementos se observaron en el navegador antes de registrar cualquier elección de consentimiento.",
  },
  rejected: {
    id: BROWSER_STATE_REJECTED_SECTION_ID,
    headingId: "public-audit-browser-state-rejected-heading",
    eyebrow: "Estado observado tras rechazar",
    heading: "Cookies, almacenamiento y terceros tras rechazar",
    intro: "Estos elementos se observaron en el navegador después de rechazar el consentimiento, con un único clic en el control de rechazo.",
  },
};

/**
 * Renders nothing when the report has no browser evidence of `phase`, so reports without that capture stay unchanged.
 * The default phase is the state before any choice; `rejected` shows the state after rejecting.
 */
export function PublicAuditReportBrowserStateSection({
  evidence, phase = "before_consent",
}: { evidence: PublicAuditPublishedReportV2["evidence"]; phase?: BrowserStatePhase }) {
  const model = buildBrowserStateModel(evidence, phase);
  if (model === null) return null;
  const copy = SECTION_COPY[phase];

  return (
    <section className="ds-audit-report__section ds-browser-state" id={copy.id} aria-labelledby={copy.headingId}>
      <p className="ds-audit-report__eyebrow">{copy.eyebrow}</p>
      <h2 id={copy.headingId}>{copy.heading}</h2>
      <p>
        {copy.intro}
        {" "}Se publican nombres de cookies, dominios y atributos. Nunca se publican sus valores.
      </p>
      <p>
        Por privacidad, no se publican los nombres de las claves de almacenamiento no reconocidas en nuestro catálogo.
        Cada una aparece con una etiqueta numerada («clave no reconocida #1», «#2»…), que identifica la clave dentro de este informe.
      </p>

      <MeasurementNotes observedAt={model.observedAt} disclaimer={false} />
      <BrowserStateTotals counts={model.counts} />
      <BrowserStateLegend />

      <BrowserStateProviders model={model} />
      <BrowserStateUnrecognized counts={model.unrecognized} />
      <BrowserStateTable model={model} />
    </section>
  );
}

function BrowserStateTotals({ counts }: { counts: BrowserStateCounts }) {
  return (
    <dl className="ds-browser-state__totals" aria-label="Totales observados">
      <div><dt>Cookies</dt><dd>{counts.cookies}</dd></div>
      <div><dt>Claves de almacenamiento</dt><dd>{counts.storageKeys}</dd></div>
      <div><dt>Peticiones a terceros</dt><dd>{counts.requests}</dd></div>
    </dl>
  );
}

function BrowserStateLegend() {
  return (
    <dl className="ds-browser-state__legend" aria-label="Leyenda">
      <div>
        <dt><span className="ds-browser-state__badge" data-recognized="true">Reconocido</span></dt>
        <dd>Figura en nuestro catálogo curado de proveedores de seguimiento, con su categoría.</dd>
      </div>
      <div>
        <dt><span className="ds-browser-state__badge" data-recognized="false">No reconocido</span></dt>
        <dd>No figura en nuestro catálogo curado. Se lista sin atribuirle finalidad ni acusación.</dd>
      </div>
    </dl>
  );
}

function BrowserStateProviders({ model }: { model: BrowserStateModel }) {
  return (
    <section className="ds-browser-state__block" aria-labelledby="public-audit-browser-state-providers">
      <h3 id="public-audit-browser-state-providers">Reconocidos en nuestro catálogo</h3>
      {model.providers.length === 0
        ? <p className="ds-audit-report__muted">Ningún elemento observado coincide con un proveedor de nuestro catálogo curado.</p>
        : (
          <ul className="ds-browser-state__providers">
            {model.providers.map((provider) => <BrowserStateProviderCard key={provider.providerId} provider={provider} />)}
          </ul>
        )}
    </section>
  );
}

function BrowserStateProviderCard({ provider }: { provider: BrowserStateProviderSummary }) {
  return (
    <li className="ds-browser-state__provider" data-category={provider.category}>
      <BrowserStateCategoryIcon category={provider.category} />
      <h4>{provider.name}</h4>
      <p className="ds-browser-state__category">{provider.categoryLabel}</p>
      <dl className="ds-browser-state__provider-counts">
        <div><dt>Cookies</dt><dd>{provider.cookieCount}</dd></div>
        <div><dt>Claves</dt><dd>{provider.storageCount}</dd></div>
        <div><dt>Peticiones</dt><dd>{provider.requestCount}</dd></div>
      </dl>
    </li>
  );
}

function BrowserStateUnrecognized({ counts }: { counts: BrowserStateCounts }) {
  const total = counts.cookies + counts.storageKeys + counts.requests;
  return (
    <section className="ds-browser-state__block" aria-labelledby="public-audit-browser-state-unrecognized">
      <h3 id="public-audit-browser-state-unrecognized">No reconocidos en nuestro catálogo</h3>
      {total === 0
        ? <p className="ds-audit-report__muted">No se observaron elementos sin reconocimiento.</p>
        : (
          <p>
            {counts.cookies} cookie(s), {counts.storageKeys} clave(s) de almacenamiento y {counts.requests} petición(es) a terceros
            no figuran en nuestro catálogo. Aparecen en el detalle sin atribuirles finalidad ni acusación. Las claves de
            almacenamiento aparecen con su etiqueta numerada, no con su nombre.
          </p>
        )}
    </section>
  );
}

function BrowserStateTable({ model }: { model: BrowserStateModel }) {
  return (
    <section className="ds-browser-state__block" aria-labelledby="public-audit-browser-state-table">
      <h3 id="public-audit-browser-state-table">Detalle observado</h3>
      <div className="ds-browser-state__table-wrap">
        <table className="ds-browser-state__table" aria-labelledby="public-audit-browser-state-table">
          <thead>
            <tr>
              <th scope="col">Tipo</th>
              <th scope="col">Nombre o clave</th>
              <th scope="col">Dominio</th>
              <th scope="col">Atributos</th>
              <th scope="col">Identificador en la URL</th>
              <th scope="col">Reconocimiento</th>
            </tr>
          </thead>
          <tbody>
            {model.rows.map((row) => (
              <tr key={row.evidenceRef} data-recognized={row.recognized ? "true" : "false"}>
                <td>{row.typeLabel}</td>
                <th scope="row">{row.name}</th>
                <td>{row.hostname}</td>
                <td>{row.attributes}</td>
                <td>{row.identifierInUrl}</td>
                <td>{row.recognitionLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
