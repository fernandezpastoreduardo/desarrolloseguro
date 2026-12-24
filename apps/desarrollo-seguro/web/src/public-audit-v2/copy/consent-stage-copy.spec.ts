import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PUBLISHED_CONSENT_STAGE_MOTIVES_V2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { describe, expect, it } from "vitest";
import { FORBIDDEN_PUBLISHED_PHRASES } from "../test-support/published-vocabulary.js";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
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
      "Durante las dos cargas independientes realizadas no se identificaron tecnologías sujetas a consentimiento ni mecanismos destinados a gestionarlo. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
    ]);
    expect(CONSENT_STAGE_INDETERMINATE_COMMON).toBe(
      "No ha sido posible completar esta comprobación con la información obtenida. No se dispone de evidencia suficiente para emitir una conclusión sobre los aspectos pendientes de evaluación.",
    );
    expect(CONSENT_STAGE_MOTIVE_COPY.location_not_declared.paragraphs).toEqual([
      "No se ha podido confirmar que la observación se realizara desde la ubicación geográfica prevista para el análisis.",
    ]);
  });

  it("B2 conserva sus dos párrafos; B1 y B3 un único literal del dictamen 37", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.consent_control_located.paragraphs).toHaveLength(1);
    expect(CONSENT_STAGE_MOTIVE_COPY.unexempt_cookies_normal_flow.paragraphs).toHaveLength(2);
    expect(CONSENT_STAGE_MOTIVE_COPY.cookie_policy_not_located.paragraphs).toEqual([
      "No se localizó información específica sobre el uso de cookies y tecnologías similares en los elementos examinados durante el análisis. Este resultado no permite determinar si dicha información está disponible por otros medios.",
    ]);
  });

  it("C12 termina con el literal aprobado del dictamen 37, punto 3", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.cookie_policy_located_unread.paragraphs).toEqual([
      "Se localizó una referencia a la información sobre cookies del sitio, pero no fue posible acceder a su contenido.",
    ]);
  });

  it("CAP4 «No evaluada» (dictamen 37, punto 3): etiqueta y literal propios, sin texto común de «No concluyente»", () => {
    expect(CONSENT_STAGE_MOTIVE_COPY.reject_observation_not_evaluated).toEqual({
      status: "indeterminate",
      source: "Dictamen n.º 37, punto 3 (CAP4)",
      label: "No evaluada",
      paragraphs: [
        "No se realizó esta comprobación y no existe resultado para esta etapa. La nota global, si se muestra, es provisional y no incorpora esta comprobación.",
      ],
    });
  });

  it("hay texto para los 19 motivos cerrados y ninguno extra", () => {
    expect(Object.keys(CONSENT_STAGE_MOTIVE_COPY).sort()).toEqual([...PUBLISHED_CONSENT_STAGE_MOTIVES_V2].sort());
  });

  // El motivo «No evaluada» (CAP4) procede del dictamen 37, que no está en el repositorio: se fija en la prueba anterior.
  it.each(PUBLISHED_CONSENT_STAGE_MOTIVES_V2.filter((m) => !CONSENT_STAGE_MOTIVE_COPY[m].source.startsWith("Dictamen n.º 37")))(
    "%s: cada párrafo aparece literal en el dictamen y su fuente está indicada", (motive) => {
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
    expect(byStatus("indeterminate")).toHaveLength(15);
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
