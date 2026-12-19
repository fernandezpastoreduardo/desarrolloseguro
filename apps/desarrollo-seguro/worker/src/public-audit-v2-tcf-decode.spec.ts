import { describe, expect, it } from "vitest";
import { decodePublicAuditV2TcfString } from "./public-audit-v2-tcf-decode.js";
import { PUBLIC_AUDIT_V2_TCF_FAILURE_REASONS } from "./public-audit-v2-tcf-parse-result.js";
import {
  PUBLIC_AUDIT_V2_TCF_MAX_STRING_LENGTH,
  PUBLIC_AUDIT_V2_TCF_MAX_SEGMENTS,
} from "./public-audit-v2-tcf-limits.js";

/*
 * CODIFICADOR DE PRUEBA (solo para round-trip). Escribe la estructura de la especificación de IAB Tech Lab
 * («Consent string and vendor list formats v2»): bits big-endian, campos de ancho fijo, rangos y mapas de bits, y
 * base64url sin relleno por segmento. No se usa en producción.
 */
const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

class TestBitWriter {
  private readonly bits: number[] = [];

  write(value: number, width: number): this {
    for (let shift = width - 1; shift >= 0; shift -= 1) {
      this.bits.push(Math.floor(value / 2 ** shift) % 2);
    }
    return this;
  }

  flag(value: boolean): this {
    return this.write(value ? 1 : 0, 1);
  }

  letterCodes(codes: readonly [number, number]): this {
    return this.write(codes[0], 6).write(codes[1], 6);
  }

  letters(code: string): this {
    return this.letterCodes(languageCodes(code));
  }

  /** Mapa de bits de 24 o 12 bits: el bit de mayor peso corresponde al identificador 1. */
  idMask(ids: readonly number[], width: number): this {
    let mask = 0;
    for (const id of ids) mask += 2 ** (width - id);
    return this.write(mask, width);
  }

  vendorSet(input: VendorInput): this {
    this.write(input.maxVendorId, 16);
    const members = new Set(input.ids);
    if (input.mode === "bitfield") {
      this.flag(false);
      for (let vendorId = 1; vendorId <= input.maxVendorId; vendorId += 1) this.flag(members.has(vendorId));
      return this;
    }
    const runs = runsOf(input.ids);
    this.flag(true).write(runs.length, 12);
    for (const run of runs) {
      if (run.start === run.end) {
        this.flag(false).write(run.start, 16);
      } else {
        this.flag(true).write(run.start, 16).write(run.end, 16);
      }
    }
    return this;
  }

  toSegment(): string {
    const padded = [...this.bits];
    while (padded.length % 6 !== 0) padded.push(0);
    let output = "";
    for (let position = 0; position < padded.length; position += 6) {
      let value = 0;
      for (let bit = 0; bit < 6; bit += 1) value = value * 2 + padded[position + bit];
      output += BASE64URL_ALPHABET.charAt(value);
    }
    return output;
  }
}

interface VendorInput {
  readonly maxVendorId: number;
  readonly ids: readonly number[];
  readonly mode: "bitfield" | "range";
}

interface RestrictionInput {
  readonly purposeId: number;
  readonly type: number;
  readonly ranges: readonly { readonly start: number; readonly end: number }[];
}

interface CoreInput {
  readonly version?: number;
  readonly created?: number;
  readonly lastUpdated?: number;
  readonly serviceSpecific?: number;
  readonly consentLanguage?: string;
  /** Códigos crudos de 6 bits de la lengua, para probar valores fuera de a-z. */
  readonly consentLanguageCodes?: readonly [number, number];
  readonly publisherCountry?: string;
  readonly purposeConsentIds?: readonly number[];
  readonly purposeLegitimateInterestIds?: readonly number[];
  readonly specialFeatureIds?: readonly number[];
  readonly vendorConsents?: VendorInput;
  readonly vendorLegitimateInterests?: VendorInput;
  readonly restrictions?: readonly RestrictionInput[];
}

interface PublisherTcInput {
  readonly pubConsentIds?: readonly number[];
  readonly pubLegitimateInterestIds?: readonly number[];
  readonly customConsentIds?: readonly number[];
  readonly customLegitimateInterestIds?: readonly number[];
  readonly numCustomPurposes?: number;
}

function languageCodes(code: string): [number, number] {
  return [code.charCodeAt(0) - 97, code.charCodeAt(1) - 97];
}

const EMPTY_VENDORS: VendorInput = { maxVendorId: 0, ids: [], mode: "bitfield" };
const DEFAULT_DISCLOSED: VendorInput = { maxVendorId: 20, ids: [1, 2, 3, 10], mode: "range" };

function runsOf(ids: readonly number[]): { start: number; end: number }[] {
  const sorted = [...new Set(ids)].sort((left, right) => left - right);
  const runs: { start: number; end: number }[] = [];
  for (const id of sorted) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.end + 1 === id) last.end = id;
    else runs.push({ start: id, end: id });
  }
  return runs;
}

function encodeCore(input: CoreInput = {}): string {
  const writer = new TestBitWriter()
    .write(input.version ?? 2, 6)
    .write(input.created ?? 2 ** 35 + 123, 36)
    .write(input.lastUpdated ?? 2 ** 35 + 456, 36)
    .write(10, 12)
    .write(3, 12)
    .write(2, 6)
    .letterCodes(input.consentLanguageCodes ?? languageCodes(input.consentLanguage ?? "es"))
    .write(120, 12)
    .write(4, 6)
    .write(input.serviceSpecific ?? 1, 1)
    .write(0, 1)
    .idMask(input.specialFeatureIds ?? [], 12)
    .idMask(input.purposeConsentIds ?? [], 24)
    .idMask(input.purposeLegitimateInterestIds ?? [], 24)
    .write(0, 1)
    .letters(input.publisherCountry ?? "es")
    .vendorSet(input.vendorConsents ?? EMPTY_VENDORS)
    .vendorSet(input.vendorLegitimateInterests ?? EMPTY_VENDORS);
  const restrictions = input.restrictions ?? [];
  writer.write(restrictions.length, 12);
  for (const restriction of restrictions) {
    writer.write(restriction.purposeId, 6).write(restriction.type, 2).write(restriction.ranges.length, 12);
    for (const range of restriction.ranges) {
      if (range.start === range.end) writer.flag(false).write(range.start, 16);
      else writer.flag(true).write(range.start, 16).write(range.end, 16);
    }
  }
  return writer.toSegment();
}

function encodeDisclosed(input: VendorInput): string {
  return new TestBitWriter().write(1, 3).vendorSet(input).toSegment();
}

function encodePublisherTc(input: PublisherTcInput = {}): string {
  const customCount = input.numCustomPurposes ?? 0;
  const writer = new TestBitWriter()
    .write(3, 3)
    .idMask(input.pubConsentIds ?? [], 24)
    .idMask(input.pubLegitimateInterestIds ?? [], 24)
    .write(customCount, 6);
  for (let id = 1; id <= customCount; id += 1) writer.flag((input.customConsentIds ?? []).includes(id));
  for (let id = 1; id <= customCount; id += 1) {
    writer.flag((input.customLegitimateInterestIds ?? []).includes(id));
  }
  return writer.toSegment();
}

interface StringOptions {
  readonly core?: CoreInput;
  readonly disclosed?: VendorInput | null;
  readonly publisherTc?: PublisherTcInput | null;
  readonly extraSegments?: readonly string[];
}

function buildTcString(options: StringOptions = {}): string {
  const segments = [encodeCore(options.core)];
  const disclosed = options.disclosed === undefined ? DEFAULT_DISCLOSED : options.disclosed;
  if (disclosed !== null) segments.push(encodeDisclosed(disclosed));
  if (options.publisherTc !== null) segments.push(encodePublisherTc(options.publisherTc ?? {}));
  return [...segments, ...(options.extraSegments ?? [])].join(".");
}

describe("decodePublicAuditV2TcfString: round-trip con el codificador de prueba", () => {
  it("decodes every core field and the three segments of a complete string", () => {
    const tcString = buildTcString({
      core: {
        created: 2 ** 35 + 123,
        lastUpdated: 2 ** 35 + 456,
        consentLanguage: "fr",
        publisherCountry: "es",
        purposeConsentIds: [1, 2],
        purposeLegitimateInterestIds: [2, 7, 10],
        specialFeatureIds: [1],
        vendorConsents: { maxVendorId: 30, ids: [1, 2, 3, 4, 9], mode: "bitfield" },
        vendorLegitimateInterests: { maxVendorId: 30, ids: [5, 6, 30], mode: "range" },
        restrictions: [{ purposeId: 2, type: 1, ranges: [{ start: 5, end: 9 }, { start: 12, end: 12 }] }],
      },
      disclosed: { maxVendorId: 40, ids: [1, 2, 3, 4, 20, 21, 40], mode: "bitfield" },
      publisherTc: {
        pubConsentIds: [1, 24],
        pubLegitimateInterestIds: [7],
        numCustomPurposes: 3,
        customConsentIds: [2],
        customLegitimateInterestIds: [1, 3],
      },
    });

    const result = decodePublicAuditV2TcfString(tcString);

    expect(result).toMatchObject({
      status: "decoded",
      core: {
        version: 2,
        createdRaw: 2 ** 35 + 123,
        lastUpdatedRaw: 2 ** 35 + 456,
        cmpId: 10,
        cmpVersion: 3,
        consentScreen: 2,
        consentLanguage: "fr",
        vendorListVersion: 120,
        tcfPolicyVersion: 4,
        isServiceSpecific: true,
        useNonStandardTexts: false,
        specialFeatureOptins: [1],
        purposeConsents: [1, 2],
        purposeLegitimateInterests: [2, 7, 10],
        purposeOneTreatment: false,
        publisherCountryCode: "es",
        vendorConsents: { maxVendorId: 30, ranges: [{ start: 1, end: 4 }, { start: 9, end: 9 }] },
        vendorLegitimateInterests: { maxVendorId: 30, ranges: [{ start: 5, end: 6 }, { start: 30, end: 30 }] },
        publisherRestrictions: [
          { purposeId: 2, restrictionType: "require_consent", vendorRanges: [{ start: 5, end: 9 }, { start: 12, end: 12 }] },
        ],
      },
      disclosedVendors: {
        maxVendorId: 40,
        ranges: [{ start: 1, end: 4 }, { start: 20, end: 21 }, { start: 40, end: 40 }],
      },
      publisherTc: {
        pubPurposesConsents: [1, 24],
        pubPurposesLegitimateInterests: [7],
        numCustomPurposes: 3,
        customPurposesConsents: [2],
        customPurposesLegitimateInterests: [1, 3],
      },
      incoherences: [],
    });
  });

  it("returns the same vendor ranges for the BitField and the Range encodings of one set", () => {
    const ids = [2, 3, 4, 50, 51, 99];
    const bitfield = decodePublicAuditV2TcfString(
      buildTcString({ disclosed: { maxVendorId: 100, ids, mode: "bitfield" } }),
    );
    const range = decodePublicAuditV2TcfString(buildTcString({ disclosed: { maxVendorId: 100, ids, mode: "range" } }));

    expect(bitfield.status).toBe("decoded");
    expect(range.status).toBe("decoded");
    if (bitfield.status !== "decoded" || range.status !== "decoded") return;
    expect(bitfield.disclosedVendors.ranges).toEqual([{ start: 2, end: 4 }, { start: 50, end: 51 }, { start: 99, end: 99 }]);
    expect(range.disclosedVendors.ranges).toEqual(bitfield.disclosedVendors.ranges);
  });

  it("reports publisherTc as null when the optional segment is absent", () => {
    const result = decodePublicAuditV2TcfString(buildTcString({ publisherTc: null }));
    expect(result).toMatchObject({ status: "decoded", publisherTc: null });
  });

  it("keeps the 36-bit timestamps exact above 32 bits", () => {
    const created = 2 ** 35 + 2 ** 20 + 7;
    const result = decodePublicAuditV2TcfString(buildTcString({ core: { created, lastUpdated: created } }));
    expect(result).toMatchObject({ status: "decoded", core: { createdRaw: created, lastUpdatedRaw: created } });
  });

  it("never returns the original string in the decoded result", () => {
    const tcString = buildTcString({ core: { purposeConsentIds: [1, 2, 3, 4, 5] } });
    const result = decodePublicAuditV2TcfString(tcString);
    expect(result.status).toBe("decoded");
    expect(JSON.stringify(result)).not.toContain(tcString);
    expect(JSON.stringify(result)).not.toContain(tcString.split(".")[0]);
  });
});

describe("decodePublicAuditV2TcfString: incoherencias de finalidades 3 a 6 (C3)", () => {
  it("marks a legitimate interest in purposes 3 to 6 as an incoherence, not as an error", () => {
    const result = decodePublicAuditV2TcfString(
      buildTcString({
        core: { purposeLegitimateInterestIds: [1, 3, 6] },
        publisherTc: { pubLegitimateInterestIds: [4, 5, 9] },
      }),
    );

    expect(result).toMatchObject({
      status: "decoded",
      incoherences: [
        { kind: "legitimate_interest_in_restricted_purpose", source: "core", purposeId: 3 },
        { kind: "legitimate_interest_in_restricted_purpose", source: "core", purposeId: 6 },
        { kind: "legitimate_interest_in_restricted_purpose", source: "publisherTc", purposeId: 4 },
        { kind: "legitimate_interest_in_restricted_purpose", source: "publisherTc", purposeId: 5 },
      ],
    });
  });

  it("allows consent (not legitimate interest) in purposes 3 to 6", () => {
    const result = decodePublicAuditV2TcfString(buildTcString({ core: { purposeConsentIds: [3, 4, 5, 6] } }));
    expect(result).toMatchObject({ status: "decoded", incoherences: [] });
  });
});

describe("decodePublicAuditV2TcfString: formato no válido (C2) y fail-closed", () => {
  it("rejects a string without disclosedVendors as an invalid format", () => {
    const result = decodePublicAuditV2TcfString(buildTcString({ disclosed: null }));
    expect(result).toEqual({
      status: "not_evaluable",
      reason: "missing_disclosed_vendors",
      field: "disclosedVendors",
    });
  });

  it("rejects an unsupported TCF version", () => {
    const result = decodePublicAuditV2TcfString(buildTcString({ core: { version: 1 } }));
    expect(result).toEqual({ status: "not_evaluable", reason: "unsupported_version", field: "core.version" });
  });

  it("rejects a core with isServiceSpecific set to 0", () => {
    const result = decodePublicAuditV2TcfString(buildTcString({ core: { serviceSpecific: 0 } }));
    expect(result).toEqual({
      status: "not_evaluable",
      reason: "service_specific_false",
      field: "core.isServiceSpecific",
    });
  });

  it("rejects a consent language whose 6-bit codes fall outside a-z", () => {
    const core = encodeCore({ consentLanguageCodes: [30, 1] });
    expect(decodePublicAuditV2TcfString(`${core}.${encodeDisclosed(DEFAULT_DISCLOSED)}`)).toEqual({
      status: "not_evaluable",
      reason: "invalid_value",
      field: "core.consentLanguage",
    });
  });

  it("rejects an empty segment produced by a trailing dot", () => {
    const result = decodePublicAuditV2TcfString(`${buildTcString()}.`);
    expect(result).toMatchObject({ status: "not_evaluable", reason: "too_many_segments" });
    const emptyMiddle = decodePublicAuditV2TcfString(`${encodeCore()}..${encodeDisclosed(DEFAULT_DISCLOSED)}`);
    expect(emptyMiddle).toMatchObject({ status: "not_evaluable", reason: "empty_segment" });
  });

  it("rejects strings longer than the configured limit before decoding them", () => {
    const result = decodePublicAuditV2TcfString("A".repeat(PUBLIC_AUDIT_V2_TCF_MAX_STRING_LENGTH + 1));
    expect(result).toEqual({ status: "not_evaluable", reason: "too_long", field: "tcString" });
  });

  it("rejects more segments than the supported maximum", () => {
    const segments = Array.from({ length: PUBLIC_AUDIT_V2_TCF_MAX_SEGMENTS + 1 }, () => "AAAA");
    expect(decodePublicAuditV2TcfString(segments.join("."))).toMatchObject({ reason: "too_many_segments" });
  });

  it("rejects a duplicated disclosedVendors segment", () => {
    const result = decodePublicAuditV2TcfString(
      buildTcString({ publisherTc: null, extraSegments: [encodeDisclosed(DEFAULT_DISCLOSED)] }),
    );
    expect(result).toEqual({ status: "not_evaluable", reason: "duplicate_segment", field: "segment2" });
  });

  it("rejects the allowedVendors segment type, which the consulted specification does not define", () => {
    const allowedVendors = new TestBitWriter().write(2, 3).vendorSet(DEFAULT_DISCLOSED).toSegment();
    const result = decodePublicAuditV2TcfString(buildTcString({ publisherTc: null, extraSegments: [allowedVendors] }));
    expect(result).toEqual({ status: "not_evaluable", reason: "unknown_segment_type", field: "segment2" });
  });

  it("rejects characters outside the base64url alphabet, including padding", () => {
    const core = encodeCore();
    expect(decodePublicAuditV2TcfString(`${core}.${encodeDisclosed(DEFAULT_DISCLOSED)}=`)).toMatchObject({
      status: "not_evaluable",
      reason: "invalid_characters",
    });
    expect(decodePublicAuditV2TcfString(`${core}+A.${encodeDisclosed(DEFAULT_DISCLOSED)}`)).toMatchObject({
      reason: "invalid_characters",
    });
  });

  it("rejects a core cut short with the truncated reason", () => {
    const core = encodeCore();
    const result = decodePublicAuditV2TcfString(core.slice(0, 8));
    expect(result).toMatchObject({ status: "not_evaluable", reason: "truncated" });
  });

  it("rejects trailing data after the core fields", () => {
    const core = encodeCore();
    // Un grupo de 4 caracteres con un bit a uno: 24 bits de cola no nulos, fuera del relleno admitido.
    const result = decodePublicAuditV2TcfString(`${core}AAAB.${encodeDisclosed(DEFAULT_DISCLOSED)}`);
    expect(result).toMatchObject({ status: "not_evaluable", reason: "trailing_data", field: "core" });
  });

  it("rejects a vendor range whose end is above MaxVendorId", () => {
    const segment = new TestBitWriter()
      .write(1, 3)
      .write(10, 16)
      .flag(true)
      .write(1, 12)
      .flag(true)
      .write(2, 16)
      .write(11, 16)
      .toSegment();
    expect(decodePublicAuditV2TcfString(`${encodeCore()}.${segment}`)).toEqual({
      status: "not_evaluable",
      reason: "invalid_value",
      field: "disclosedVendors.range.entry",
    });
  });

  it("rejects a range whose start is zero (vendor identifiers start at 1)", () => {
    const segment = new TestBitWriter().write(1, 3).write(5, 16).flag(true).write(1, 12).flag(false).write(0, 16).toSegment();
    expect(decodePublicAuditV2TcfString(`${encodeCore()}.${segment}`)).toMatchObject({ reason: "invalid_value" });
  });

  it("rejects a publisher restriction with purpose 0", () => {
    const core = encodeCore({ restrictions: [{ purposeId: 0, type: 0, ranges: [{ start: 1, end: 1 }] }] });
    expect(decodePublicAuditV2TcfString(`${core}.${encodeDisclosed(DEFAULT_DISCLOSED)}`)).toMatchObject({
      reason: "invalid_value",
      field: "core.publisherRestrictions.purposeId",
    });
  });

  it("rejects a non-string input without throwing", () => {
    for (const input of [undefined, null, 42, {}, ["x"]]) {
      expect(decodePublicAuditV2TcfString(input)).toEqual({
        status: "not_evaluable",
        reason: "not_a_string",
        field: "tcString",
      });
    }
  });

  it("rejects an empty string as an empty segment", () => {
    expect(decodePublicAuditV2TcfString("")).toMatchObject({ status: "not_evaluable", reason: "empty_segment" });
  });
});

describe("decodePublicAuditV2TcfString: entradas mutadas (no lanza excepciones)", () => {
  it("returns a controlled result for thousands of mutated strings", () => {
    const valid = buildTcString({
      core: { purposeLegitimateInterestIds: [2, 7], purposeConsentIds: [1] },
      publisherTc: { pubLegitimateInterestIds: [2], numCustomPurposes: 2, customConsentIds: [1] },
    });
    const alphabet = `${"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"}.=+ `;
    let seed = 20261219;
    const nextRandom = (limit: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % limit;
    };

    for (let iteration = 0; iteration < 3000; iteration += 1) {
      const characters = valid.split("");
      const mutations = 1 + nextRandom(4);
      for (let mutation = 0; mutation < mutations; mutation += 1) {
        const position = nextRandom(characters.length);
        characters[position] = alphabet.charAt(nextRandom(alphabet.length));
      }
      const cut = nextRandom(3) === 0 ? nextRandom(characters.length) : characters.length;
      const candidate = characters.slice(0, cut).join("");

      const result = decodePublicAuditV2TcfString(candidate);

      if (result.status === "decoded") {
        expect(result.core.version).toBe(2);
      } else {
        expect(PUBLIC_AUDIT_V2_TCF_FAILURE_REASONS).toContain(result.reason);
        expect(result.field.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("decodePublicAuditV2TcfString: cadenas de ejemplo de la especificación IAB", () => {
  // Cadenas copiadas de «IAB Tech Lab - Consent string and vendor list formats v2» (sección de formato y de macros).
  // No se han contrastado byte a byte con el fichero original: se obtuvieron mediante una extracción automática del
  // documento. Por eso estas pruebas fijan lo observado y no valores de negocio.
  const OFFICIAL_CORE = "CQSbk4AQSbk4ANwAAAENAwCgAAAAAAAAAAYgACPAAAAA";
  const OFFICIAL_DISCLOSED = "IDKQA4AAgAKAGQAygAAA";
  const OFFICIAL_PUBLISHER_TC = "YAAAAAAAAAAA";

  it("decodes the official core segment on its own (version 2, isServiceSpecific 1)", () => {
    const result = decodePublicAuditV2TcfString(OFFICIAL_CORE);
    // El núcleo se lee completo; la cadena sin disclosedVendors se rechaza por formato, como debe.
    expect(result).toEqual({ status: "not_evaluable", reason: "missing_disclosed_vendors", field: "disclosedVendors" });
  });

  // Valores de negocio del texto de IAB (copia raw de master del repositorio GDPR-Transparency-and-Consent-Framework,
  // TCFv2, sección «Disclosed Vendors» y ejemplo de formato):
  // MaxVendorId 404; RangeEntry 1 (intervalo 1-5), 100 (único) y 404 (único). Son 7 proveedores divulgados.
  const OFFICIAL_DISCLOSED_VENDORS = {
    maxVendorId: 404,
    ranges: [
      { start: 1, end: 5 },
      { start: 100, end: 100 },
      { start: 404, end: 404 },
    ],
  };

  it("decodes the official disclosedVendors segment with the values stated by the specification", () => {
    const result = decodePublicAuditV2TcfString(`${OFFICIAL_CORE}.${OFFICIAL_DISCLOSED}`);
    expect(result).toMatchObject({ status: "decoded", disclosedVendors: OFFICIAL_DISCLOSED_VENDORS });
  });

  it("decodes the official three-segment example with the same disclosedVendors", () => {
    const result = decodePublicAuditV2TcfString(`${OFFICIAL_CORE}.${OFFICIAL_DISCLOSED}.${OFFICIAL_PUBLISHER_TC}`);
    expect(result).toMatchObject({ status: "decoded", disclosedVendors: OFFICIAL_DISCLOSED_VENDORS });
    expect(result).toHaveProperty("publisherTc");
  });
});
