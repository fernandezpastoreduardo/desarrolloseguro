import {
  calculatePublicAuditTransparencyV1,
  type PublicAuditTransparencyCategoryV1,
  type PublicAuditTransparencyDeclarationV1,
  type PublicAuditTransparencyMeasurementV1,
  type PublicAuditTransparencySignalV1,
} from "@desarrolloseguro/core/public-audit-transparency-v1";
import {
  TRANSPARENCY_CATEGORY_COPY,
  TRANSPARENCY_COPY as COPY,
  TRANSPARENCY_SIGNAL_TEXTS as TEXTS,
  TRANSPARENCY_SIGNAL_TITLES,
} from "../../copy/transparency-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { formatObservedAt } from "./accessibility-text.js";
import type { TransparencyIconName } from "./transparency-icons.js";

export const TRANSPARENCY_BLOCK_ORDER = 115;

export type TransparencyCategory = {
  key: string;
  label: string;
  official: string | null;
  icon: TransparencyIconName;
  declared: string;
};

export type TransparencyModel = {
  state: "measured" | "incomplete" | "not-measured";
  score: string;
  provisional: boolean;
  coverage: string;
  signals: { code: string; title: string; text: string }[];
  data: TransparencyCategory[];
  actions: TransparencyCategory[];
  partnerLines: string[];
  notes: string[];
  source: string | null;
};

function signalText(signal: PublicAuditTransparencySignalV1): string {
  switch (signal.code) {
    case "TR-B1": return TEXTS["TR-B1"](signal.clicks!.accept, signal.clicks!.reject);
    case "TR-B2": return TEXTS["TR-B2"](signal.count!);
    case "TR-C1": return TEXTS["TR-C1"](signal.count!);
    case "TR-C2": return TEXTS["TR-C2"](signal.count!);
    default: return TEXTS[signal.code];
  }
}

function category({ group, id, partners }: PublicAuditTransparencyCategoryV1, total: number): TransparencyCategory {
  const known = TRANSPARENCY_CATEGORY_COPY[group][id];
  return {
    key: `${group}-${id}`,
    label: known?.label ?? COPY.unknownCategory(id),
    official: known?.official ?? null,
    icon: known?.icon ?? "tag",
    declared: COPY.declaredBy(partners, total),
  };
}

/** Las dos cifras solo cuando difieren; si coinciden o solo hay una, una frase. */
function partnerLines({ partnerCounts: { panel, tcfString } }: PublicAuditTransparencyDeclarationV1): string[] {
  if (panel !== null && tcfString !== null && panel !== tcfString) {
    return [COPY.panelPartners(panel), COPY.stringPartners(tcfString)];
  }
  const count = panel ?? tcfString;
  return count === null ? [] : [COPY.partners(count)];
}

function listNotes({ listStatus, list }: PublicAuditTransparencyDeclarationV1): string[] {
  if (listStatus === "not_presented") return [COPY.noList];
  if (list === null) return [COPY.unreadable];
  if (list.withoutInformation > 0) return [COPY.withoutInformation(list.withoutInformation, list.total)];
  return list.incomplete ? [COPY.incomplete] : [];
}

function measurementOf(report: PublicAuditReport): PublicAuditTransparencyMeasurementV1 | null {
  return report.policyVersion === "public-audit-published-report-v2" ? report.transparencyMeasurement ?? null : null;
}

/** Presentador puro. Sin `transparencyMeasurement` devuelve `null`: el bloque no se pinta. */
export function selectTransparency(report: PublicAuditReport): TransparencyModel | null {
  const measurement = measurementOf(report);
  if (measurement === null) return null;
  const { signals, declaration } = measurement;
  const result = calculatePublicAuditTransparencyV1(signals);
  const list = declaration?.list ?? null;
  const categories = (groups: readonly string[]) => list === null ? []
    : list.categories.filter(({ group }) => groups.includes(group)).map((entry) => category(entry, list.total));
  return {
    state: result.score === null ? "not-measured" : result.provisional ? "incomplete" : "measured",
    score: result.score === null ? COPY.noScore : COPY.score(result.score),
    provisional: result.score !== null && result.provisional,
    coverage: COPY.coverage(result.coverage.resolved, result.coverage.total),
    signals: signals.filter(({ code }) => result.applied.includes(code))
      .map((signal) => ({ code: signal.code, title: TRANSPARENCY_SIGNAL_TITLES[signal.code], text: signalText(signal) })),
    data: categories(["data"]),
    actions: categories(["feature", "special_feature"]),
    partnerLines: declaration === null ? [] : partnerLines(declaration),
    notes: declaration === null ? [COPY.unreadable] : listNotes(declaration),
    source: declaration === null ? null : COPY.source(formatObservedAt(measurement.observedAt)),
  };
}
