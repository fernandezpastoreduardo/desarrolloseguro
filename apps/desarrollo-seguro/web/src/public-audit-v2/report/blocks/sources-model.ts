import type { PublicAuditReport } from "../report-block.js";
import { buildHistoryHref } from "../../public-audit-v2-routes.js";
import { formatAuditDate } from "../public-audit-report-copy.js";
import { SOURCE_KIND_LABEL } from "../../copy/sources-copy.js";

export type SourceItem = {
  key: string;
  /** Id actual del elemento (`public-audit-source-*`): otras secciones aún lo citan hasta UI-11. */
  anchorId: string;
  kind: string;
  title: string;
  origin: string;
  details: Array<{ term: string; value: string }>;
  /** URL tal como la declara la fuente; se muestra como texto cuando no hay enlace. */
  url: string;
  /** Destino del enlace: solo https. Ausente si la URL no es https o no se puede interpretar. */
  href?: string;
};

export type SourcesModel = { sources: SourceItem[]; hostname: string; historyHref: string };

/** Presentador puro de las fuentes del informe. */
export function selectSources(report: PublicAuditReport): SourcesModel {
  return {
    hostname: report.hostname,
    historyHref: buildHistoryHref(report.hostname),
    sources: report.sources.map((source) => ({
      key: `${source.sourceRef}:${source.version}`,
      anchorId: `public-audit-source-${source.sourceRef}`,
      kind: SOURCE_KIND_LABEL[source.kind],
      title: source.title,
      origin: `${source.issuer} · ${source.jurisdiction} · ${source.language}`,
      details: [
        { term: "Versión", value: source.version },
        { term: "Revisión", value: source.revision },
        { term: "Licencia", value: source.license },
        { term: "Consultada", value: formatAuditDate(source.retrievedAt) },
        { term: "Revisada", value: formatAuditDate(source.reviewedAt) },
      ],
      url: source.url,
      href: httpsUrlOrUndefined(source.url),
    })),
  };
}

/** Solo se enlazan fuentes https: cualquier otro esquema o una URL mal formada no genera enlace. */
function httpsUrlOrUndefined(value: string): string | undefined {
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}
