import { describe, expect, it } from "vitest";
import {
  publicAuditSingleScoreBeforeChoiceAccreditedV1,
  publicAuditSingleScoreNoticeAbsentV1,
} from "@desarrolloseguro/core/public-audit-published-single-score-v1";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { publishConsentNotice } from "./public-audit-v2-consent-notice-publication.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";

const GA = { name: "_ga", domain: ".example.com" };
const TECH = { name: "sessionid", domain: "example.com" };

function load(
  probe: PublicAuditV2NoticeProbe | undefined,
  cookies: Array<{ name: string; domain: string }> = [],
  controlNodes: unknown[] = [],
): PublicAuditV2BrowserObservation {
  return {
    status: "observed", requestedHostname: "example.com", pageLoad: "complete",
    cookies: cookies.map((cookie) => ({ ...cookie })),
    consentStageCapture: {
      snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
      controlNodes,
      ...(probe === undefined ? {} : { noticeProbe: probe }),
    },
  } as unknown as PublicAuditV2BrowserObservation;
}

function probe(overrides: Partial<PublicAuditV2NoticeProbe> = {}): PublicAuditV2NoticeProbe {
  return {
    status: "read", observedMs: 6000, firstVisibleMs: 1000, withoutScrolling: true,
    options: ["accept", "reject"], unclassifiedOverlay: false, cookieFirstSeen: [{ ...GA, atMs: 2000 }], ...overrides,
  };
}

const run = (a: PublicAuditV2BrowserObservation, b: PublicAuditV2BrowserObservation, rejectLocated = false) =>
  publishConsentNotice([a, b], INTEGRATED_TRACKER_COOKIE_RECOGNIZER, rejectLocated);

describe("publishConsentNotice (aviso visible al entrar)", () => {
  it("sin sonda en ninguna carga (bandera apagada) no publica nada", () => {
    expect(run(load(undefined), load(undefined))).toBeUndefined();
  });

  it("aviso visible en las dos cargas con la cookie de seguimiento después", () => {
    expect(run(load(probe(), [GA]), load(probe({ firstVisibleMs: 1400 }), [GA]))).toEqual({
      version: 1, visible: "yes", appearedAfterMs: 1400, observedMs: 6000, visibleWithoutScrolling: true,
      options: ["accept", "reject"], trackingOrder: "tracking_after_notice", loadsAgree: true,
    });
  });

  it("cookie de seguimiento antes de que el aviso fuera visible", () => {
    const early = probe({ cookieFirstSeen: [{ ...GA, atMs: 300 }] });
    expect(run(load(early, [GA]), load(early, [GA]))).toMatchObject({ visible: "yes", trackingOrder: "tracking_before_notice" });
  });

  it("sin aviso y con cookie de seguimiento: tracking_without_notice, sin instante ni opciones", () => {
    const none = probe({ firstVisibleMs: null, withoutScrolling: null, options: [] });
    expect(run(load(none, [GA]), load(none, [GA]))).toEqual({
      version: 1, visible: "no", appearedAfterMs: null, observedMs: 6000, visibleWithoutScrolling: null,
      options: [], trackingOrder: "tracking_without_notice", loadsAgree: true,
    });
  });

  it("sin aviso y sin cookies de seguimiento (solo técnicas): no_tracking_cookies", () => {
    const none = probe({ firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [{ ...TECH, atMs: 10 }] });
    expect(run(load(none, [TECH]), load(none, [TECH]))).toMatchObject({ visible: "no", trackingOrder: "no_tracking_cookies" });
  });

  it("una cookie de seguimiento que la sonda no vio se cuenta al final de la ventana", () => {
    expect(run(load(probe({ cookieFirstSeen: [] }), [GA]), load(probe({ cookieFirstSeen: [] }), [GA]))).toMatchObject({
      trackingOrder: "tracking_after_notice",
    });
  });

  it("cargas discordantes en la visibilidad: undetermined con loadsAgree false", () => {
    const none = probe({ firstVisibleMs: null, withoutScrolling: null, options: [] });
    expect(run(load(probe(), [GA]), load(none, [GA]))).toMatchObject({ visible: "undetermined", loadsAgree: false, trackingOrder: "undetermined" });
  });

  it("una carga con la sonda fallida o ausente es undetermined sin discordancia", () => {
    expect(run(load(probe({ status: "failed" })), load(probe()))).toMatchObject({ visible: "undetermined", loadsAgree: true });
    expect(run(load(undefined), load(probe()))).toMatchObject({ visible: "undetermined", loadsAgree: true });
  });

  it("requiere desplazarse si alguna carga no lo veía sin desplazarse; opciones comunes", () => {
    const result = run(load(probe({ withoutScrolling: false, options: ["accept", "configure"] }), []), load(probe({ options: ["accept"] }), []));
    expect(result).toMatchObject({ visibleWithoutScrolling: false, options: ["accept"] });
  });

  describe("coherencia con los demás detectores (nunca «no vimos ningún aviso» si alguien vio señales)", () => {
    const none = (): PublicAuditV2NoticeProbe => probe({ firstVisibleMs: null, withoutScrolling: null, options: [] });
    const REJECT_NODE = { role: "button", text: "Rechazar todo", domId: null, consentContainer: true };

    it("un elemento superpuesto con texto de cookies sin clasificar: undetermined", () => {
      const overlay = { ...none(), unclassifiedOverlay: true };
      expect(run(load(overlay, [GA]), load(overlay, [GA]))).toMatchObject({ visible: "undetermined", loadsAgree: true });
    });

    it("el detector de controles de la etapa vio un control de consentimiento y la sonda no vio aviso: undetermined", () => {
      expect(run(load(none(), [GA], [REJECT_NODE]), load(none(), [GA], [REJECT_NODE]))).toMatchObject({ visible: "undetermined" });
    });

    it("el paso de rechazo localizó un control y la sonda no vio aviso: undetermined", () => {
      expect(run(load(none(), [GA]), load(none(), [GA]), true)).toMatchObject({ visible: "undetermined" });
    });

    it("con aviso visible las opciones son la unión de la sonda y del detector", () => {
      const onlyAccept = probe({ options: ["accept"] });
      expect(run(load(onlyAccept, [], [REJECT_NODE]), load(onlyAccept, [], [REJECT_NODE]))).toMatchObject({ visible: "yes", options: ["accept", "reject"] });
    });

    it("sin ninguna señal sigue siendo «no»", () => {
      expect(run(load(none(), [GA]), load(none(), [GA]))).toMatchObject({ visible: "no" });
    });
  });

  it("órdenes distintos entre cargas: trackingOrder undetermined pero el aviso se conserva", () => {
    const late = probe({ firstVisibleMs: 3000 });
    expect(run(load(probe(), [GA]), load(late, [GA]))).toMatchObject({ visible: "yes", trackingOrder: "undetermined" });
  });
});

describe("carga sin verificar o incompleta: la ausencia de aviso no se afirma", () => {
  const unverified = (observation: PublicAuditV2BrowserObservation): PublicAuditV2BrowserObservation =>
    ({ ...observation, pageLoad: "incomplete", egressUnverified: true });
  const incomplete = (observation: PublicAuditV2BrowserObservation): PublicAuditV2BrowserObservation =>
    ({ ...observation, pageLoad: "incomplete" });
  const none = probe({ firstVisibleMs: null, withoutScrolling: null, options: [] });
  const complete = () => load(none, [GA]);

  it.each([
    ["egressUnverified en la carga 1", unverified(complete()), complete()],
    ["egressUnverified en la carga 2", complete(), unverified(complete())],
    ["egressUnverified en ambas", unverified(complete()), unverified(complete())],
    ["la carga 1 incompleta", incomplete(complete()), complete()],
    ["las dos cargas incompletas", incomplete(complete()), incomplete(complete())],
  ])("sin aviso visto y con %s: «no se sabe», nunca ausente", (_name, first, second) => {
    const result = run(first, second);

    expect(result).toMatchObject({ visible: "undetermined", trackingOrder: "undetermined" });
    expect(publicAuditSingleScoreNoticeAbsentV1(result)).toBe(false);
    expect(publicAuditSingleScoreBeforeChoiceAccreditedV1(result)).toBe(false);
  });

  it("el aviso visto sigue visible con la carga incompleta o sin verificar", () => {
    for (const change of [incomplete, unverified]) {
      expect(run(change(load(probe(), [GA])), change(load(probe(), [GA]))))
        .toMatchObject({ visible: "yes", trackingOrder: "tracking_after_notice" });
    }
  });

  it("con las dos cargas completas y sin aviso sigue siendo ausente", () => {
    expect(publicAuditSingleScoreNoticeAbsentV1(run(complete(), complete()))).toBe(true);
  });
});

describe("carga sin verificar o incompleta: tampoco se afirma que no haya cookies de seguimiento", () => {
  const unverified = (observation: PublicAuditV2BrowserObservation): PublicAuditV2BrowserObservation =>
    ({ ...observation, pageLoad: "incomplete", egressUnverified: true });
  const incomplete = (observation: PublicAuditV2BrowserObservation): PublicAuditV2BrowserObservation =>
    ({ ...observation, pageLoad: "incomplete" });
  const without = () => load(probe({ cookieFirstSeen: [] }), [TECH]);
  const after = () => load(probe(), [GA]);
  const before = () => load(probe({ cookieFirstSeen: [{ ...GA, atMs: 300 }] }), [GA]);
  const orderOfRun = (a: PublicAuditV2BrowserObservation, b: PublicAuditV2BrowserObservation) => run(a, b)?.trackingOrder;

  it.each([
    ["egressUnverified en ambas", unverified(without()), unverified(without())],
    ["egressUnverified en una", unverified(without()), without()],
    ["las dos incompletas", incomplete(without()), incomplete(without())],
    ["una incompleta", without(), incomplete(without())],
  ])("aviso visto, sin cookie de seguimiento y con %s: orden sin determinar", (_name, first, second) => {
    expect(run(first, second)).toMatchObject({ visible: "yes", trackingOrder: "undetermined" });
  });

  it("con las dos cargas completas sí se afirma que no las hay", () => {
    expect(orderOfRun(without(), without())).toBe("no_tracking_cookies");
  });

  it.each([
    ["la completa vio la cookie y la incompleta no", after(), incomplete(without()), "tracking_after_notice"],
    ["la incompleta la vio y la completa no", incomplete(before()), without(), "tracking_before_notice"],
    ["la sin verificar la vio y la otra sin verificar no", unverified(after()), unverified(without()), "tracking_after_notice"],
    ["las dos la vieron con órdenes distintos: manda la completa", after(), incomplete(before()), "tracking_after_notice"],
    ["dos incompletas con órdenes distintos", incomplete(after()), incomplete(before()), "undetermined"],
    ["dos completas que discrepan, como antes", after(), without(), "undetermined"],
  ] as const)("cargas que difieren: %s", (_name, first, second, expected) => {
    expect(orderOfRun(first, second)).toBe(expected);
    expect(orderOfRun(second, first)).toBe(expected);
  });
});

describe("carga sin verificar o incompleta: tampoco se afirma que la primera capa no ofrezca rechazar (L4)", () => {
  const incomplete = (observation: PublicAuditV2BrowserObservation): PublicAuditV2BrowserObservation =>
    ({ ...observation, pageLoad: "incomplete" });
  const layer = (rejection: "none" | "clear") => () =>
    load(probe({ options: ["accept"], firstLayer: { readComplete: true, rejection, acknowledgeOnly: false } }), [GA]);

  it("sin «rechazar» visto y una carga incompleta, la primera capa no consta leída", () => {
    expect(run(incomplete(layer("none")()), layer("none")())?.firstLayer?.readComplete).toBe(false);
  });

  it("con las dos cargas completas sí consta, y un «rechazar» visto vale aunque la carga esté incompleta", () => {
    expect(run(layer("none")(), layer("none")())?.firstLayer?.readComplete).toBe(true);
    expect(run(incomplete(layer("clear")()), layer("clear")())?.firstLayer?.readComplete).toBe(true);
  });
});
describe("«rechazar» visto en una sola carga", () => {
  const layer = (options: ("accept" | "reject")[]) =>
    load(probe({ options, firstLayer: { readComplete: true, rejection: "none", acknowledgeOnly: false } }), [GA]);

  it("la primera capa no afirma que no haya rechazo", () => {
    expect(run(layer(["accept", "reject"]), layer(["accept"]))?.firstLayer?.rejection).toBe("unclear");
    expect(run(layer(["accept"]), layer(["accept", "reject"]))?.firstLayer?.rejection).toBe("unclear");
  });
});
