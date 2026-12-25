import { describe, expect, it } from "vitest";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import { publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { cleanObservedLoad, completeSnapshot, contextualControl } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

type Load = ReturnType<typeof cleanObservedLoad>;
const publish = (first: Load, second: Load = first) =>
  publishConsentStage(publicationInputOf({ loads: [first, second], cookiePolicy: { state: "not_located" } }),
    INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage;
const informative = () => cleanObservedLoad({ controlNodes: [contextualControl("Entendido")] });
const signals = () => cleanObservedLoad({ snapshot: { ...completeSnapshot(), tcfApiPresent: true } });
const notApplicable = { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" };

describe("CLAVES: aviso visto en una etapa «no aplica»", () => {
  it("sin aviso no hay nota", () => {
    expect(publish(cleanObservedLoad())).toEqual(notApplicable);
  });

  it("un aviso informativo en cualquiera de las cargas se anota", () => {
    const expected = { ...notApplicable, notes: ["informational_notice_observed"] };
    expect(publish(informative())).toEqual(expected);
    expect(publish(cleanObservedLoad(), informative())).toEqual(expected);
  });

  it("un diálogo sin control de informar no basta para decir que hay aviso informativo", () => {
    const dialog = cleanObservedLoad({ snapshot: {
      ...completeSnapshot(), scopes: [{ kind: "document", nodes: [{ tag: "div", role: "dialog" }] }],
    } });
    expect(publish(dialog)).toEqual({ ...notApplicable, notes: ["consent_notice_signals_observed"] });
  });

  it("con otros indicios de aviso no se afirma que sea informativo sin opciones", () => {
    expect(publish(signals(), informative())).toEqual({ ...notApplicable, notes: ["consent_notice_signals_observed"] });
  });
});
