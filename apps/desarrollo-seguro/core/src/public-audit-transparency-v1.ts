/**
 * Dimensión Transparencia (spec agentic-guidelines/desarrollo-seguro/public-audit-v2-transparency.md): contrato cerrado de
 * lo que se publica y cálculo de su nota propia. Peso cero: este módulo no lee ni modifica la nota global, la rúbrica ni
 * la cobertura del informe. No admite nombres, identificadores de socios ni texto libre.
 */

export const PUBLIC_AUDIT_TRANSPARENCY_VERSION_V1 = "public-audit-transparency-v1" as const;

export const PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 = [
  "TR-A1", "TR-A2", "TR-A3", "TR-A4", "TR-B1", "TR-B2", "TR-B3", "TR-B4", "TR-B5", "TR-B6", "TR-C1", "TR-C2", "TR-D1", "TR-D2",
] as const;
export type PublicAuditTransparencySignalCodeV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1)[number];

/**
 * `TR-B5` (no hay un rechazo claro) y `TR-B6` (tras elegir solo lo funcional siguen tecnologías de publicidad o
 * seguimiento) esperan a que el motor exponga el dato: solo «no medida» o «no aplica», y sin puntos hasta entonces.
 */
export const PUBLIC_AUDIT_TRANSPARENCY_UNEXPOSED_CODES_V1 = ["TR-B5", "TR-B6"] as const;
type ScoredCode = Exclude<PublicAuditTransparencySignalCodeV1, "TR-C1" | typeof PUBLIC_AUDIT_TRANSPARENCY_UNEXPOSED_CODES_V1[number]>;

/** Puntos fijos. `TR-C1` va por tramos según el número de socios. */
export const PUBLIC_AUDIT_TRANSPARENCY_POINTS_V1: Readonly<Record<ScoredCode, number>> = {
  "TR-A1": 20, "TR-A2": 15, "TR-A3": 10, "TR-A4": 5, "TR-B1": 25, "TR-B2": 15, "TR-B3": 10, "TR-B4": 25,
  "TR-C2": 5, "TR-D1": 10, "TR-D2": 5,
};

/**
 * Socios declarados (decisión del 2026-12-25, dictamen #43): más de `above` socios resta `points`. Son criterio interno
 * del método, no un límite legal.
 */
export const PUBLIC_AUDIT_TRANSPARENCY_PARTNER_TIERS_V1 = [
  { above: 800, points: 30 }, { above: 500, points: 20 }, { above: 250, points: 10 },
] as const;
const PARTNERS_WITHOUT_POINTS = PUBLIC_AUDIT_TRANSPARENCY_PARTNER_TIERS_V1[2].above;

export const PUBLIC_AUDIT_TRANSPARENCY_FAMILIES_V1 = [
  { family: "A", ceiling: 25, codes: ["TR-A1", "TR-A2", "TR-A3", "TR-A4"] },
  { family: "B", ceiling: 40, codes: ["TR-B1", "TR-B2", "TR-B3", "TR-B4"] },
  { family: "C", ceiling: 35, codes: ["TR-C1", "TR-C2"] },
  { family: "D", ceiling: 15, codes: ["TR-D1", "TR-D2"] },
] as const;

/**
 * Techo conjunto de las prácticas del aviso (B) y los socios (C): suman entre sí hasta aquí. Con A y D, los techos
 * suman 85 y la nota mínima es 15.
 */
export const PUBLIC_AUDIT_TRANSPARENCY_NOTICE_GROUP_V1 = { families: ["B", "C"], ceiling: 45 } as const;

/** Lo que resta una señal detectada, antes de los máximos de grupo. */
export function publicAuditTransparencySignalPointsV1({ code, count }: PublicAuditTransparencySignalV1): number {
  if (code !== "TR-C1") return PUBLIC_AUDIT_TRANSPARENCY_POINTS_V1[code as ScoredCode] ?? 0;
  return PUBLIC_AUDIT_TRANSPARENCY_PARTNER_TIERS_V1.find(({ above }) => count! > above)?.points ?? 0;
}

export const PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_STATES_V1 = [
  "detected", "not_detected", "not_applicable", "not_measured",
] as const;
export type PublicAuditTransparencySignalStateV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_STATES_V1)[number];

export type PublicAuditTransparencySignalV1 = {
  code: PublicAuditTransparencySignalCodeV1;
  state: PublicAuditTransparencySignalStateV1;
  /** Solo en `TR-B1` detectada. `reject: null`: no está en la primera capa y no se han contado sus clics. */
  clicks?: { accept: number; reject: number | null; rejectOnFirstLayer: boolean };
  /** Solo en `TR-B2` (finalidades activadas), `TR-C1` (socios declarados) y `TR-C2` (sin finalidad) detectadas. */
  count?: number;
  /** Solo en `TR-A1` detectada: se leyeron los textos legales enlazados y ninguno incluye la política. */
  legalTextsRead?: true;
};

export const PUBLIC_AUDIT_TRANSPARENCY_CATEGORY_GROUPS_V1 = ["data", "feature", "special_feature"] as const;
export type PublicAuditTransparencyCategoryGroupV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_CATEGORY_GROUPS_V1)[number];

export type PublicAuditTransparencyCategoryV1 = {
  group: PublicAuditTransparencyCategoryGroupV1;
  id: number;
  partners: number;
};

export type PublicAuditTransparencyPartnerListV1 = {
  total: number;
  withoutInformation: number;
  incomplete: boolean;
  categories: PublicAuditTransparencyCategoryV1[];
};

/** Lo declarado por el sitio o su CMP en el aviso. Ningún dato procede de una lista externa. */
export type PublicAuditTransparencyDeclarationV1 = {
  partnerCounts: { panel: number | null; tcfString: number | null };
  listStatus: "read" | "not_presented" | "unreadable";
  list: PublicAuditTransparencyPartnerListV1 | null;
};

/**
 * Datos que el propio sitio declara recabar, él o sus socios y terceros, si se acepta. Solo nombres de datos: catálogo
 * cerrado en orden de publicación, sin citas ni nombres de empresas. No se comparan con lo observado ni puntúan.
 */
export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1 = [
  "precise_location", "location", "browsing_data",
  "ip_address", "cookie_identifiers", "unique_identifiers", "device_identifiers",
  "device_characteristics", "devices_used", "interactions", "profile_data",
  "email", "phone", "name", "registration_data", "personal_data",
] as const;
export type PublicAuditTransparencyDeclaredDataCodeV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1)[number];

/** Lo que dicen el aviso o muro y su panel de preferencias. La política enlazada no aporta datos. */
export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1 = ["notice", "panel"] as const;
export type PublicAuditTransparencyDeclaredSourceV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1)[number];

/** Cómo llama el texto a quienes recaban o reciben el dato. Nunca un nombre propio. */
export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_RECIPIENTS_V1 = ["partners", "providers", "third_parties", "collaborators"] as const;
export type PublicAuditTransparencyDeclaredRecipientV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_RECIPIENTS_V1)[number];

export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_STATUSES_V1 = ["declared", "none_recognized", "unreadable", "not_applicable"] as const;
export type PublicAuditTransparencyDeclaredStatusV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_STATUSES_V1)[number];

export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_UNREADABLE_REASONS_V1 = ["notice_unread", "time_limit", "read_error"] as const;
export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_NOT_APPLICABLE_REASONS_V1 = ["no_notice", "no_accept_option"] as const;
export type PublicAuditTransparencyDeclaredReasonV1 =
  | (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_UNREADABLE_REASONS_V1)[number]
  | (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_NOT_APPLICABLE_REASONS_V1)[number];

export const PUBLIC_AUDIT_TRANSPARENCY_DECLARED_NOT_READ_REASONS_V1 = ["time_limit", "read_error", "not_offered"] as const;
export type PublicAuditTransparencyDeclaredNotReadReasonV1 = (typeof PUBLIC_AUDIT_TRANSPARENCY_DECLARED_NOT_READ_REASONS_V1)[number];

export type PublicAuditTransparencyDeclaredDataItemV1 = {
  code: PublicAuditTransparencyDeclaredDataCodeV1;
  recipients: PublicAuditTransparencyDeclaredRecipientV1[];
  sources: PublicAuditTransparencyDeclaredSourceV1[];
};

export type PublicAuditTransparencyDeclaredDataV1 = {
  status: PublicAuditTransparencyDeclaredStatusV1;
  reason: PublicAuditTransparencyDeclaredReasonV1 | null;
  sourcesRead: PublicAuditTransparencyDeclaredSourceV1[];
  sourcesNotRead: { source: PublicAuditTransparencyDeclaredSourceV1; reason: PublicAuditTransparencyDeclaredNotReadReasonV1 }[];
  items: PublicAuditTransparencyDeclaredDataItemV1[];
};

export type PublicAuditTransparencyMeasurementV1 = {
  measurementVersion: typeof PUBLIC_AUDIT_TRANSPARENCY_VERSION_V1;
  observedAt: string;
  signals: PublicAuditTransparencySignalV1[];
  declaration: PublicAuditTransparencyDeclarationV1 | null;
  /** Ausente: informe sin esta lista; no se pinta. */
  declaredData?: PublicAuditTransparencyDeclaredDataV1;
};

export type PublicAuditTransparencyResultV1 = {
  /** `null`: ninguna señal observada («Sin nota»). */
  score: number | null;
  provisional: boolean;
  coverage: { resolved: number; total: number };
  /** Sin aviso ni socios y sin nada que restar. */
  notApplicable: boolean;
  /** Señales que restan y se muestran, sin las que repiten un hecho ya contado. */
  applied: PublicAuditTransparencySignalCodeV1[];
};

export function calculatePublicAuditTransparencyV1(
  signals: readonly PublicAuditTransparencySignalV1[],
): PublicAuditTransparencyResultV1 {
  const detected = new Map(signals.filter(({ state }) => state === "detected").map((signal) => [signal.code, signal]));
  const repeated = (code: PublicAuditTransparencySignalCodeV1): boolean =>
    code === "TR-A2" && detected.has("TR-A1") ||
    code === "TR-B1" && detected.has("TR-B4") ||
    code === "TR-B3" && detected.get("TR-B1")?.clicks?.rejectOnFirstLayer === false;
  const applied = PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.filter((code) => detected.has(code) && !repeated(code));
  const byFamily = PUBLIC_AUDIT_TRANSPARENCY_FAMILIES_V1.map(({ family, ceiling, codes }) => {
    const points = applied.filter((code) => (codes as readonly string[]).includes(code))
      .reduce((sum, code) => sum + publicAuditTransparencySignalPointsV1(detected.get(code)!), 0);
    return { family, points: Math.min(points, ceiling) };
  });
  const group = PUBLIC_AUDIT_TRANSPARENCY_NOTICE_GROUP_V1;
  const sumOf = (grouped: boolean) => byFamily
    .filter(({ family }) => (group.families as readonly string[]).includes(family) === grouped)
    .reduce((sum, { points }) => sum + points, 0);
  const subtracted = sumOf(false) + Math.min(sumOf(true), group.ceiling);
  const seen = ({ state }: PublicAuditTransparencySignalV1): boolean => state === "detected" || state === "not_detected";
  const ofNotice = (code: PublicAuditTransparencySignalCodeV1): boolean => /^TR-[BC]/u.test(code);
  const noticeObserved = signals.some((signal) => ofNotice(signal.code) && seen(signal));
  // Nota solo con al menos la mitad de lo aplicable medido; lo que no puede existir sale del total.
  const applicable = signals.filter(({ state }) => state !== "not_applicable").length;
  const measured = signals.filter(seen).length;
  const enough = measured > 0 && measured * 2 >= applicable;
  return {
    // Nunca un 100 por no haber qué medir: sin restas, hace falta haber observado el aviso o los socios.
    score: enough && (subtracted > 0 || noticeObserved) ? 100 - subtracted : null,
    notApplicable: subtracted === 0 && signals.filter(({ code }) => ofNotice(code)).every(({ state }) => state === "not_applicable"),
    provisional: measured < applicable,
    coverage: { resolved: measured, total: applicable },
    applied,
  };
}

const MAX_COUNT = 100_000;
const MAX_CATEGORIES = 64;

export function parsePublicAuditTransparencyMeasurementV1(input: unknown): PublicAuditTransparencyMeasurementV1 {
  const declaredData = isRecord(input) && Object.hasOwn(input, "declaredData");
  const value = record(input, ["measurementVersion", "observedAt", "signals", "declaration",
    ...(declaredData ? ["declaredData"] : [])]);
  if (value.measurementVersion !== PUBLIC_AUDIT_TRANSPARENCY_VERSION_V1 || !isCanonicalUtc(value.observedAt) ||
      !Array.isArray(value.signals) || value.signals.length !== PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.length) invalid();
  return {
    measurementVersion: PUBLIC_AUDIT_TRANSPARENCY_VERSION_V1,
    observedAt: value.observedAt,
    signals: value.signals.map((signal, index) => parseSignal(signal, PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1[index]!)),
    declaration: value.declaration === null ? null : parseDeclaration(value.declaration),
    ...(declaredData ? { declaredData: parseDeclaredData(value.declaredData) } : {}),
  };
}

function parseDeclaredData(input: unknown): PublicAuditTransparencyDeclaredDataV1 {
  const value = record(input, ["status", "reason", "sourcesRead", "sourcesNotRead", "items"]);
  const { status, reason } = value;
  if (!isOneOf(PUBLIC_AUDIT_TRANSPARENCY_DECLARED_STATUSES_V1, status)) invalid();
  const sourcesRead = parseClosedList(value.sourcesRead, PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1);
  const sourcesNotRead = parseSourcesNotRead(value.sourcesNotRead, sourcesRead);
  if (!Array.isArray(value.items)) invalid();
  let previous = -1;
  const items = value.items.map((entry): PublicAuditTransparencyDeclaredDataItemV1 => {
    const item = record(entry, ["code", "recipients", "sources"]);
    if (!isOneOf(PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1, item.code)) invalid();
    // En el orden del catálogo, que es el de publicación; así tampoco se repite ninguno.
    const position = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1.indexOf(item.code);
    if (position <= previous) invalid();
    previous = position;
    const recipients = parseClosedList(item.recipients, PUBLIC_AUDIT_TRANSPARENCY_DECLARED_RECIPIENTS_V1);
    const sources = parseClosedList(item.sources, PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1);
    if (sources.length === 0 || !sources.every((source) => sourcesRead.includes(source))) invalid();
    return { code: item.code, recipients, sources };
  });
  const read = status === "declared" || status === "none_recognized";
  if ((status === "declared") !== (items.length > 0) || sourcesRead.includes("notice") !== read ||
      (!read && sourcesRead.length > 0)) invalid();
  if (read ? reason !== null : !isOneOf<PublicAuditTransparencyDeclaredReasonV1>(status === "unreadable"
    ? PUBLIC_AUDIT_TRANSPARENCY_DECLARED_UNREADABLE_REASONS_V1
    : PUBLIC_AUDIT_TRANSPARENCY_DECLARED_NOT_APPLICABLE_REASONS_V1, reason)) invalid();
  return { status, reason: reason as PublicAuditTransparencyDeclaredReasonV1 | null, sourcesRead, sourcesNotRead, items };
}

function parseClosedList<T extends string>(input: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(input) || new Set(input).size !== input.length) invalid();
  return input.map((entry) => isOneOf(allowed, entry) ? entry : invalid());
}

function parseSourcesNotRead(
  input: unknown,
  sourcesRead: readonly PublicAuditTransparencyDeclaredSourceV1[],
): PublicAuditTransparencyDeclaredDataV1["sourcesNotRead"] {
  if (!Array.isArray(input)) invalid();
  const seen = new Set<string>(sourcesRead);
  return input.map((entry) => {
    const { source, reason } = record(entry, ["source", "reason"]);
    if (!isOneOf(PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1, source) || seen.has(source) ||
        !isOneOf(PUBLIC_AUDIT_TRANSPARENCY_DECLARED_NOT_READ_REASONS_V1, reason)) invalid();
    seen.add(source);
    return { source, reason };
  });
}

function parseSignal(input: unknown, code: PublicAuditTransparencySignalCodeV1): PublicAuditTransparencySignalV1 {
  const state = isRecord(input) ? input.state : null;
  if (!isOneOf(PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_STATES_V1, state)) invalid();
  if ((PUBLIC_AUDIT_TRANSPARENCY_UNEXPOSED_CODES_V1 as readonly string[]).includes(code) &&
      state !== "not_measured" && state !== "not_applicable" &&
      // `TR-B5` ya se puede descartar: hay rechazo claro cuando la primera capa lo ofrece.
      !(code === "TR-B5" && state === "not_detected")) invalid();
  const detail = state !== "detected" ? null : code === "TR-B1" ? "clicks" : code === "TR-B2" || code === "TR-C1" || code === "TR-C2" ? "count" : null;
  const legalTextsRead = code === "TR-A1" && state === "detected" && isRecord(input) && Object.hasOwn(input, "legalTextsRead");
  const value = record(input, legalTextsRead ? ["code", "state", "legalTextsRead"]
    : detail === null ? ["code", "state"] : ["code", "state", detail]);
  if (value.code !== code) invalid();
  if (detail === "count") return { code, state, count: integer(value.count, code === "TR-C1" ? PARTNERS_WITHOUT_POINTS + 1 : 1) };
  if (detail === "clicks") {
    const clicks = record(value.clicks, ["accept", "reject", "rejectOnFirstLayer"]);
    if (typeof clicks.rejectOnFirstLayer !== "boolean") invalid();
    return { code, state, clicks: {
      accept: integer(clicks.accept, 1), reject: clicks.reject === null ? null : integer(clicks.reject, 1),
      rejectOnFirstLayer: clicks.rejectOnFirstLayer,
    } };
  }
  if (legalTextsRead) {
    if (value.legalTextsRead !== true) invalid();
    return { code, state, legalTextsRead: true };
  }
  return { code, state };
}

function parseDeclaration(input: unknown): PublicAuditTransparencyDeclarationV1 {
  const value = record(input, ["partnerCounts", "listStatus", "list"]);
  const counts = record(value.partnerCounts, ["panel", "tcfString"]);
  if (!isOneOf(["read", "not_presented", "unreadable"] as const, value.listStatus) ||
      (value.listStatus === "read") !== (value.list !== null)) invalid();
  return {
    partnerCounts: {
      panel: counts.panel === null ? null : integer(counts.panel, 0),
      tcfString: counts.tcfString === null ? null : integer(counts.tcfString, 0),
    },
    listStatus: value.listStatus,
    list: value.list === null ? null : parseList(value.list),
  };
}

function parseList(input: unknown): PublicAuditTransparencyPartnerListV1 {
  const value = record(input, ["total", "withoutInformation", "incomplete", "categories"]);
  const total = integer(value.total, 1);
  const withoutInformation = integer(value.withoutInformation, 0);
  if (typeof value.incomplete !== "boolean" || withoutInformation > total || !Array.isArray(value.categories) ||
      value.categories.length > MAX_CATEGORIES) invalid();
  const seen = new Set<string>();
  const categories = value.categories.map((entry) => {
    const category = record(entry, ["group", "id", "partners"]);
    if (!isOneOf(PUBLIC_AUDIT_TRANSPARENCY_CATEGORY_GROUPS_V1, category.group)) invalid();
    const parsed = { group: category.group, id: integer(category.id, 1), partners: integer(category.partners, 1) };
    const key = `${parsed.group}:${parsed.id}`;
    if (parsed.partners > total || seen.has(key)) invalid();
    seen.add(key);
    return parsed;
  });
  return { total, withoutInformation, incomplete: value.incomplete, categories };
}

function record(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isRecord(input) || Reflect.ownKeys(input).length !== keys.length || !keys.every((key) => Object.hasOwn(input, key))) invalid();
  return input;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function integer(input: unknown, minimum: number): number {
  if (typeof input !== "number" || !Number.isSafeInteger(input) || input < minimum || input > MAX_COUNT) invalid();
  return input;
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

function isCanonicalUtc(input: unknown): input is string {
  return typeof input === "string" && !Number.isNaN(Date.parse(input)) && new Date(input).toISOString() === input;
}

function invalid(): never {
  throw new Error("invalid_public_audit_transparency_v1");
}
