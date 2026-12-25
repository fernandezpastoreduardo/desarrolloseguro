import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  PUBLISHED_CONSENT_STAGE_NOTES_V2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { describe, expect, it } from "vitest";
import { FORBIDDEN_PUBLISHED_PHRASES } from "../test-support/published-vocabulary.js";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_NOTE_COPY,
  CONSENT_STAGE_STATUS_LABELS,
} from "./consent-stage-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; el dictamen está en la raíz del repositorio.
const DICTAMEN = readFileSync(
  resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-16-etapa-consentimiento-evaluacion-global.md"),
  "utf8",
);

// Vocabulario que la tarea T6-2 prohíbe fuera de los literales aprobados (ninguno de ellos lo contiene).
const FORBIDDEN_STAGE_WORDS = ["sin aviso", "sin banner", "cumple", "infracción", "incumplimiento", "riesgo", "sanción"] as const;

describe("Literales de la etapa de consentimiento (dictamen n.º 16, A, B y C)", () => {
  it("etiquetas públicas de los tres estados", () => {
    expect(CONSENT_STAGE_STATUS_LABELS).toEqual({
      not_applicable: "No aplica",
      applicable: "Evaluada",
      indeterminate: "No concluyente",
    });
  });

  it("A1, texto común de C y C1 (solo el primer literal), exactos", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.no_unexempt_cookies_two_loads.paragraphs).toEqual([
      "Durante las dos cargas independientes realizadas no se han identificado tecnologías sujetas a consentimiento ni mecanismos destinados a gestionarlo. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
    ]);
    expect(CONSENT_STAGE_INDETERMINATE_COMMON).toBe(
      "No ha sido posible completar esta comprobación con la información obtenida. No se dispone de evidencia suficiente para emitir una conclusión sobre los aspectos pendientes de evaluación.",
    );
    expect(CONSENT_STAGE_MOTIVE_COPY.location_not_declared.paragraphs).toEqual([
      "No se ha podido confirmar que la observación se realizara desde la ubicación geográfica prevista para el análisis.",
    ]);
  });

  it("B2 y B3 conservan sus dos párrafos; B1 uno", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.consent_control_located.paragraphs).toHaveLength(1);
    expect(CONSENT_STAGE_MOTIVE_COPY.unexempt_cookies_normal_flow.paragraphs).toHaveLength(2);
    expect(CONSENT_STAGE_MOTIVE_COPY.cookie_policy_not_located.paragraphs).toHaveLength(2);
  });

  it("hay texto para los 19 motivos cerrados y ninguno extra", () => {
    expect(Object.keys(CONSENT_STAGE_MOTIVE_COPY).sort()).toEqual([...PUBLISHED_CONSENT_STAGE_MOTIVES_V2].sort());
  });

  // El motivo de CLAVES es provisional y no tiene literal en el dictamen: se comprueba que así conste.
  it("el motivo sin dictamen se declara provisional", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.recognized_exemption_undetermined.source).toBe("Dictamen n.º 43 (literal recibido de la central)");
  });

  it("el motivo del tercero colgado es provisional, pendiente del abogado, y no cita ningún dictamen", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.third_party_unresponsive.source).toMatch(/^PROVISIONAL, pendiente del abogado/u);
  });

  it.each(PUBLISHED_CONSENT_STAGE_MOTIVES_V2.filter((motive) => motive !== "recognized_exemption_undetermined" && motive !== "third_party_unresponsive"))("%s: cada párrafo aparece literal en el dictamen y su fuente está indicada", (motive) => {
    const copy = CONSENT_STAGE_MOTIVE_COPY[motive];
    expect(copy.source).toMatch(/^Dictamen n\.º 16, [ABC]\d?/u);
    expect(copy.paragraphs.length).toBeGreaterThan(0);
    for (const paragraph of copy.paragraphs) expect(DICTAMEN).toContain(paragraph);
  });

  it("el texto común de C aparece literal en el dictamen", () => {
    expect(DICTAMEN).toContain(CONSENT_STAGE_INDETERMINATE_COMMON);
  });

  it("cada motivo se asocia al estado que le corresponde (A: no aplica, B: aplicable, C: indeterminado)", () => {
    const byStatus = (status: string) => PUBLISHED_CONSENT_STAGE_MOTIVES_V2.filter((m) => CONSENT_STAGE_MOTIVE_COPY[m].status === status);
    expect(byStatus("not_applicable")).toEqual(["no_unexempt_cookies_two_loads"]);
    expect(byStatus("applicable")).toEqual(["consent_control_located", "unexempt_cookies_normal_flow", "cookie_policy_not_located"]);
    expect(byStatus("indeterminate")).toHaveLength(16);
  });

  it("ningún literal contiene vocabulario prohibido", () => {
    const all = [
      ...Object.values(CONSENT_STAGE_STATUS_LABELS),
      CONSENT_STAGE_INDETERMINATE_COMMON,
      ...Object.values(CONSENT_STAGE_MOTIVE_COPY).flatMap((copy) => copy.paragraphs),
    ].join(" ").toLocaleLowerCase("es");
    for (const word of [...FORBIDDEN_STAGE_WORDS, ...FORBIDDEN_PUBLISHED_PHRASES]) expect(all).not.toContain(word);
  });
});

describe("notas de claves (CLAVES, textos provisionales)", () => {
  it("cada código tiene un texto propio y ninguno exime", () => {
    const texts = PUBLISHED_CONSENT_STAGE_NOTES_V2.map((note) => CONSENT_STAGE_NOTE_COPY[note]);
    expect(new Set(texts).size).toBe(PUBLISHED_CONSENT_STAGE_NOTES_V2.length);
    const own = PUBLISHED_CONSENT_STAGE_NOTES_V2.filter((note) => !note.startsWith("site_"));
    for (const note of own) expect(CONSENT_STAGE_NOTE_COPY[note]).not.toMatch(/exent[ao]|técnica/iu);
  });
});
