import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { DATA_FLOWS_COPY } from "../../copy/data-flows-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { CheckRowList, type CheckRow } from "./check-row-list.js";
import { CONNECTION_GROUPS_COPY } from "../../copy/connection-groups-copy.js";
import { ConnectionGroups } from "./connection-groups.js";
import { selectConnectionGroups } from "./connection-groups-presenter.js";
import { buildDataFlowsModel, type DataFlowRow, type DataFlowsModel } from "./data-flows-presenter.js";
import "./data-flows.scss";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

function flowRow(flow: DataFlowRow): CheckRow {
  return {
    id: flow.id,
    label: <>El navegador hizo una petición a <span className="ds-data-flows__host">{flow.hostname}</span>.</>,
    detail: `${flow.category} · ${flow.phase} · Certeza: ${flow.certainty}`,
    state: flow.state,
  };
}

function attributionRows(model: DataFlowsModel): CheckRow[] {
  if (model.flows.length === 0) return [];
  const { identified, total, state } = model.attribution;
  return [{ id: "attribution", label: `Destinatarios identificados con fuente pública: ${identified} de ${total}.`, state }];
}

function Attributions({ flow }: { flow: DataFlowRow }) {
  return (
    <li className="ds-data-flows__destination">
      <h3 className="ds-data-flows__host">{flow.hostname}</h3>
      {flow.attributions.length === 0
        ? <p className="ds-data-flows__muted">{DATA_FLOWS_COPY.unattributedDestination}</p>
        : flow.attributions.map((attribution) => (
          <p key={attribution.kind}>
            {DATA_FLOWS_COPY.attributionKindLabels[attribution.kind]}: <strong>{attribution.name}</strong>
            <span className="ds-data-flows__muted"> · {attribution.sourceTitles.length} fuente(s), {attribution.evidenceCount} evidencia(s)</span>
            {attribution.sourceTitles.map((title) => (
              // Referencia de texto, sin ancla (D-UI-4): el título identifica la fuente que figura en «Fuentes».
              <span className="ds-data-flows__source" key={title}>Fuente: {title}</span>
            ))}
          </p>
        ))}
    </li>
  );
}

/** Bloque «Datos y destinatarios»: conexiones del navegador y a quién llegan; la evidencia pública va en el detalle técnico. */
export function DataFlowsBlock({ report }: { report: Report }) {
  const model = buildDataFlowsModel(report);
  const connections = (model.thirdPartyConnections ?? []).map((connection): CheckRow => ({
    id: connection.id,
    label: <>El navegador hizo una petición a <span className="ds-data-flows__host">{connection.hostname}</span>.</>,
    detail: connection.phase,
    state: "measured",
  }));
  const rows = [...model.flows.map(flowRow), ...connections, ...attributionRows(model)];
  const destinations = model.flows.length + connections.length;
  const groups = selectConnectionGroups(report);
  return (
    <ReportBlock
      id={DATA_FLOWS_COPY.id}
      eyebrow={DATA_FLOWS_COPY.eyebrow}
      title={DATA_FLOWS_COPY.title}
      meaning={DATA_FLOWS_COPY.meaning}
      state={model.state}
      pictogram={<Pictogram name="globe" />}
      technical={(
        <TechnicalDetails summary={`${DATA_FLOWS_COPY.technicalSummary} (${model.evidence.length})`}>
          <ul className="ds-data-flows__evidence">
            {model.evidence.map((item) => (
              <li key={item.id}><b>{item.type}</b> · <span>{item.phase}</span> · <span>{item.subject}</span></li>
            ))}
          </ul>
          <span>{DATA_FLOWS_COPY.technicalPrivacyNote}</span>
        </TechnicalDetails>
      )}
    >
      <p>{DATA_FLOWS_COPY.recipientDefinition}</p>
      {model.observationLabel === "" ? null : <p className="ds-data-flows__muted">{model.observationLabel}</p>}
      {groups === null ? null : <ConnectionGroups model={groups} />}
      {rows.length === 0 && model.thirdPartyConnections === null ? <p>{DATA_FLOWS_COPY.noFlows}</p> : null}
      {rows.length === 0 ? null : (
        <TechnicalDetails summary={CONNECTION_GROUPS_COPY.detail(destinations)}>
          <CheckRowList rows={rows} label="Conexiones y destinatarios" />
          {model.flows.length > 0 && <ul className="ds-data-flows__destinations" aria-label="Atribuciones verificadas por destino">
            {model.flows.map((flow) => <Attributions key={flow.id} flow={flow} />)}
          </ul>}
        </TechnicalDetails>
      )}
    </ReportBlock>
  );
}
