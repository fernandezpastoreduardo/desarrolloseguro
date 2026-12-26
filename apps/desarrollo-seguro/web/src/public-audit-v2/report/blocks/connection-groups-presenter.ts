import { CONNECTION_GROUPS_COPY } from "../../copy/connection-groups-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { BROWSER_STATE_CATEGORY_LABELS } from "./browser-state-presenter.js";
import { browserProviderName } from "./browser-state-provider-names.js";

export type ConnectionGroup = { readonly id: string; readonly label: string; readonly detail: string | null; readonly count: number };

export type ConnectionGroupsModel = { readonly total: number; readonly groups: readonly ConnectionGroup[] };

type Recognized = { readonly providers: Set<string>; readonly categories: Set<string> };

/**
 * Dominios de terceros observados, cada uno en un solo grupo: el proveedor que reconoce el catálogo curado en alguna
 * de sus peticiones, o «sin identificar». Nunca se deduce la empresa del nombre del dominio. `null`: no hay dominios.
 */
export function selectConnectionGroups(report: PublicAuditReport): ConnectionGroupsModel | null {
  const hosts = new Map<string, Recognized>();
  const at = (hostname: string) => {
    const known = hosts.get(hostname) ?? { providers: new Set<string>(), categories: new Set<string>() };
    hosts.set(hostname, known);
    return known;
  };
  for (const flow of report.dataFlows) at(flow.destinationHostname);
  for (const row of report.evidence) {
    if (row.type !== "third_party_request") continue;
    const host = at(row.hostname);
    const recognition = "recognition" in row ? row.recognition : null;
    if (recognition?.origin !== "curated" || recognition.providerId === null) continue;
    host.providers.add(browserProviderName(recognition.providerId));
    host.categories.add(BROWSER_STATE_CATEGORY_LABELS[recognition.category]);
  }
  if (hosts.size === 0) return null;
  return { total: hosts.size, groups: groupHosts([...hosts.values()]) };
}

function groupHosts(hosts: readonly Recognized[]): ConnectionGroup[] {
  const groups = new Map<string, ConnectionGroup>();
  let unattributed = 0;
  for (const { providers, categories } of hosts) {
    if (providers.size === 0) { unattributed += 1; continue; }
    // Un dominio con varios proveedores reconocidos cuenta una vez, en el grupo que los nombra a todos.
    const label = joined(providers);
    const count = (groups.get(label)?.count ?? 0) + 1;
    groups.set(label, { id: label, label, detail: joined(categories), count });
  }
  const sorted = [...groups.values()].sort((left, right) => right.count - left.count || left.label.localeCompare(right.label, "es"));
  return unattributed === 0 ? sorted
    : [...sorted, { id: "unattributed", label: CONNECTION_GROUPS_COPY.unattributed, detail: null, count: unattributed }];
}

const joined = (values: ReadonlySet<string>) => [...values].sort((left, right) => left.localeCompare(right, "es")).join(" y ");
