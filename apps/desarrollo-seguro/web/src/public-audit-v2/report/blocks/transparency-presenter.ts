import {
  calculatePublicAuditTransparencyV1,
  publicAuditTransparencySignalPointsV1,
  type PublicAuditTransparencyCategoryV1,
  type PublicAuditTransparencyDeclarationV1,
  type PublicAuditTransparencyMeasurementV1,
  type PublicAuditTransparencySignalV1,
} from "@desarrolloseguro/core/public-audit-transparency-v1";
import {
  TRANSPARENCY_CATEGORY_COPY,
  TRANSPARENCY_CHECK_NAMES,
  TRANSPARENCY_COPY as COPY,
  TRANSPARENCY_DECLARED_DATA_COPY as DECLARED,
  TRANSPARENCY_DECLARED_DATA_LABELS,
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

export type TransparencyDeclaredData = {
  items: { code: string; label: string; source: string; quote: { intro: string; text: string } | null }[];
  notes: string[];
};

export type TransparencyModel = {
  state: "measured" | "incomplete" | "not-measured" | "not-applicable";
  score: string;
  provisional: boolean;
  coverage: string;
  signals: { code: string; title: string; text: string; points: string }[];
  /** Comprobaciones medidas sin incidencias, por su nombre. */
  measured: string[];
  /** Comprobaciones sin medir, por su nombre: no restan. */
  unmeasured: string[];
  /** Solo cuando los máximos de grupo recortan la suma de las señales. */
  capNote: string | null;
  /** Lo que el sitio declara compartir al aceptar. `null`: la medición no lo trae. */
  declaredData: TransparencyDeclaredData | null;
  data: TransparencyCategory[];
  actions: TransparencyCategory[];
  partnerLines: string[];
  /** Dictamen #43 §8: siempre que haya cifra, reste o no. */
  partnerStatement: string | null;
  disclaimer: string | null;
  notes: string[];
  source: string | null;
};

function signalText(signal: PublicAuditTransparencySignalV1, report: PublicAuditReport): string {
  switch (signal.code) {
    case "TR-A1": return TEXTS["TR-A1"](signal.legalTextsRead === true);
    case "TR-B1": return TEXTS["TR-B1"](signal.clicks!.accept, signal.clicks!.reject);
    case "TR-B2": return TEXTS["TR-B2"](signal.count!);
    case "TR-B6": return TEXTS["TR-B6"](pressedButtonLabel(report));
    case "TR-C2": return TEXTS["TR-C2"](signal.count!);
    default: return TEXTS[signal.code];
  }
}

/** TR-B6 describe lo visto tras pulsar un botón: sin su rótulo no hay nada que citar. */
function pressedButtonLabel(report: PublicAuditReport): string {
  const label = "consentChoice" in report ? report.consentChoice?.buttonLabel : undefined;
  if (!label) throw new Error("transparency_tr_b6_without_button_label");
  return label;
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

/** Cada cifra con su procedencia; si las dos coinciden, una sola frase. */
function partnerLines({ partnerCounts: { panel, tcfString } }: PublicAuditTransparencyDeclarationV1): string[] {
  if (panel !== null && panel === tcfString) return [COPY.partners(panel)];
  return [
    ...(panel === null ? [] : [COPY.panelPartners(panel)]),
    ...(tcfString === null ? [] : [COPY.stringPartners(tcfString)]),
    ...(panel === null || tcfString === null ? [] : [COPY.partnersDiffer]),
  ];
}

/** La cifra que el aviso enseña, o la de la cadena TC si no enseña ninguna: la misma que puede restar. */
function partnerStatement({ partnerCounts: { panel, tcfString } }: PublicAuditTransparencyDeclarationV1): string | null {
  const counts = [panel, tcfString].filter((count): count is number => count !== null && count > 0);
  return counts.length === 0 ? null : COPY.partnerStatement(counts[0]!);
}

function listNotes({ listStatus, list }: PublicAuditTransparencyDeclarationV1): string[] {
  if (listStatus === "not_presented") return [COPY.noList];
  if (list === null) return [COPY.unreadable];
  if (list.withoutInformation > 0) return [COPY.withoutInformation(list.withoutInformation, list.total)];
  return list.incomplete ? [COPY.incomplete] : [];
}

function declaredDataOf({ declaredData }: PublicAuditTransparencyMeasurementV1): TransparencyDeclaredData | null {
  if (declaredData === undefined) return null;
  const { items, sourcesRead } = declaredData;
  return {
    items: items.map(({ code, sources, quote }) => ({
      code, label: TRANSPARENCY_DECLARED_DATA_LABELS[code], source: DECLARED.source(sources),
      quote: quote === null ? null : { intro: DECLARED.quoteIntro(quote.source), text: quote.text },
    })),
    notes: [DECLARED.read(sourcesRead), items.length === 0 ? DECLARED.none : DECLARED.note],
  };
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
  const applied = signals.filter(({ code }) => result.applied.includes(code));
  const sum = applied.reduce((total, signal) => total + publicAuditTransparencySignalPointsV1(signal), 0);
  return {
    state: result.notApplicable ? "not-applicable"
      : result.score === null ? "not-measured" : result.provisional ? "incomplete" : "measured",
    score: result.notApplicable ? COPY.notApplicable : result.score === null ? COPY.noScore : COPY.score(result.score),
    measured: signals.filter(({ state }) => state === "not_detected").map(({ code }) => TRANSPARENCY_CHECK_NAMES[code]),
    unmeasured: signals.filter(({ state }) => state === "not_measured").map(({ code }) => TRANSPARENCY_CHECK_NAMES[code]),
    capNote: result.score !== null && sum > 100 - result.score ? COPY.capNote(sum, 100 - result.score) : null,
    provisional: result.score !== null && result.provisional,
    coverage: COPY.coverage(result.coverage.resolved, result.coverage.total),
    signals: applied.map((signal) => ({
      code: signal.code, title: TRANSPARENCY_SIGNAL_TITLES[signal.code], text: signalText(signal, report),
      points: (result.score === null ? COPY.wouldSubtract : COPY.subtracts)(publicAuditTransparencySignalPointsV1(signal)),
    })),
    declaredData: declaredDataOf(measurement),
    data: categories(["data"]),
    actions: categories(["feature", "special_feature"]),
    partnerLines: declaration === null ? [] : partnerLines(declaration),
    // Sin aviso (no aplica) no hay declaración que leer: «no hemos podido leerla» contradiría el «No aplica».
    notes: declaration === null ? (result.notApplicable ? [] : [COPY.unreadable]) : listNotes(declaration),
    partnerStatement: declaration === null ? null : partnerStatement(declaration),
    disclaimer: declaration === null || list !== null ? null : COPY.disclaimer,
    source: declaration === null ? null
      : (list === null ? COPY.source : COPY.listSource)(formatObservedAt(measurement.observedAt)),
  };
}

/** Estado de su fila en «Notas por partes»: sin cifra. Sin medición en el informe, la fila no cambia. */
export function resolveTransparencyCardState(report: PublicAuditReport): "measured" | "not_evaluated" | "not_applicable" | undefined {
  const model = selectTransparency(report);
  if (model === null) return undefined;
  if (model.state === "not-applicable") return "not_applicable";
  return model.state === "not-measured" ? "not_evaluated" : "measured";
}
