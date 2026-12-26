import { CONNECTION_GROUPS_COPY } from "../../copy/connection-groups-copy.js";
import type { ConnectionGroupsModel } from "./connection-groups-presenter.js";
import "./connection-groups.scss";

/** Resultado de «Con quién se conecta»: el total y una barra por grupo. La barra solo repite la cifra escrita. */
export function ConnectionGroups({ model }: { model: ConnectionGroupsModel }) {
  return (
    <div className="ds-connection-groups">
      <p className="ds-connection-groups__total">{CONNECTION_GROUPS_COPY.total(model.total)}</p>
      <ul aria-label={CONNECTION_GROUPS_COPY.listLabel}>
        {model.groups.map((group) => (
          <li key={group.id}>
            <span><strong>{group.label}</strong>{group.detail === null ? null : ` · ${group.detail}`}</span>
            <span>{CONNECTION_GROUPS_COPY.domains(group.count)}</span>
            <meter className="ds-connection-groups__bar" min={0} max={model.total} value={group.count} aria-hidden="true" />
          </li>
        ))}
      </ul>
    </div>
  );
}
