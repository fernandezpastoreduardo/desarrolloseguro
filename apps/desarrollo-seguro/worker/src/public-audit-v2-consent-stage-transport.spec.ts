import { describe, expect, it } from "vitest";
import {
  consentStageCaptureIssues,
  MAX_CONSENT_CONTROL_NODES,
  MAX_CONSENT_CONTROL_TEXT_CHARS,
  MAX_NOTICE_NODE_CLASSES,
  MAX_POLICY_LINK_CANDIDATES,
  MAX_POLICY_LINK_HREF_CHARS,
  MAX_POLICY_LINK_TEXT_CHARS,
} from "./public-audit-v2-consent-stage-transport.js";
import {
  MAX_NOTICE_DEPTH,
  MAX_NOTICE_LABEL_CHARS,
  MAX_NOTICE_SCOPES,
  MAX_NOTICE_TREE_NODES,
} from "./public-audit-v2-notice-snapshot-limits.js";

function capture(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    snapshot: {
      truncation: null,
      tcfApiPresent: false,
      scopes: [{ kind: "document", nodes: [{ tag: "div", children: [{ tag: "button", labelText: "Aceptar" }] }] }],
    },
    controlNodes: [{ role: "button", text: "Aceptar" }],
    ...overrides,
  };
}

/** Árbol plano de `count` nodos `div` bajo la raíz del documento (cuenta nodos sin profundidad). */
function flatNodes(count: number): Array<{ tag: string }> {
  return Array.from({ length: count }, () => ({ tag: "div" }));
}

/** Cadena anidada de `depth` niveles (cada nodo con un único hijo). */
function chain(depth: number): Record<string, unknown> {
  let node: Record<string, unknown> = { tag: "span" };
  for (let level = 1; level < depth; level += 1) node = { tag: "span", children: [node] };
  return node;
}

describe("consent stage capture transport contract (T2b, tarea 1)", () => {
  it("accepts a well-formed capture with a snapshot and control nodes", () => {
    expect(consentStageCaptureIssues(capture())).toEqual([]);
  });

  it("accepts a snapshot with a truncation reason, a frame and an inaccessible frame", () => {
    const value = capture({
      snapshot: {
        truncation: "budget",
        tcfApiPresent: true,
        scopes: [
          { kind: "document", nodes: [] },
          { kind: "frame", nodes: [{ tag: "iframe", id: "cmp", classes: ["cookie"], role: "dialog", ariaModal: true }] },
          { kind: "frame_inaccessible" },
        ],
      },
    });
    expect(consentStageCaptureIssues(value)).toEqual([]);
  });

  it("accepts a control node with its optional context, state and visibility measure", () => {
    const value = capture({
      controlNodes: [{
        role: "link", text: "Rechazar", domId: "onetrust-reject-all-handler", mechanismKey: "dialog-1",
        consentContainer: true, saveCategoryState: "all_off",
        measure: { box: { x: 0, y: 0, width: 120, height: 40 }, opacity: 1, visibility: "visible", centerCovered: false },
      }],
    });
    expect(consentStageCaptureIssues(value)).toEqual([]);
  });

  it("accepts a control with empty text, because an icon button can have no visible name", () => {
    expect(consentStageCaptureIssues(capture({ controlNodes: [{ role: "button", text: "" }] }))).toEqual([]);
  });

  it("rejects a capture with missing or extra top-level fields instead of filling defaults", () => {
    expect(consentStageCaptureIssues({ snapshot: capture().snapshot })).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues({ ...capture(), extra: true })).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(null)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects a snapshot without exactly one document scope first", () => {
    const noDocument = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "frame", nodes: [] }] } });
    const twoDocuments = capture({
      snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }, { kind: "document", nodes: [] }] },
    });
    const emptyScopes = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [] } });
    for (const value of [noDocument, twoDocuments, emptyScopes]) {
      expect(consentStageCaptureIssues(value)).toEqual(["consent_stage_capture_invalid"]);
    }
  });

  it("rejects an unknown truncation reason and a non-boolean tcfApiPresent", () => {
    const badTruncation = capture({ snapshot: { truncation: "text", tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] } });
    const badTcf = capture({ snapshot: { truncation: null, tcfApiPresent: "yes", scopes: [{ kind: "document", nodes: [] }] } });
    expect(consentStageCaptureIssues(badTruncation)).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(badTcf)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects node fields outside the closed list, such as text content or attributes", () => {
    const withText = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "p", textContent: "x" }] }] } });
    const withHref = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "a", href: "https://x.example/" }] }] } });
    expect(consentStageCaptureIssues(withText)).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(withHref)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects a tag outside the pattern and text with control characters", () => {
    const badTag = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "DIV" }] }] } });
    const controlChar = capture({ controlNodes: [{ role: "button", text: "Acep\u0007tar" }] });
    expect(consentStageCaptureIssues(badTag)).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(controlChar)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("accepts a label at the limit and rejects a longer label as a limit", () => {
    const atLimit = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "button", labelText: "a".repeat(MAX_NOTICE_LABEL_CHARS) }] }] } });
    const over = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "button", labelText: "a".repeat(MAX_NOTICE_LABEL_CHARS + 1) }] }] } });
    expect(consentStageCaptureIssues(atLimit)).toEqual([]);
    expect(consentStageCaptureIssues(over)).toEqual(["consent_stage_capture_limit_exceeded"]);
  });

  it("caps the number of classes per node", () => {
    const classes = Array.from({ length: MAX_NOTICE_NODE_CLASSES + 1 }, (_, index) => `c${index}`);
    const value = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "div", classes }] }] } });
    expect(consentStageCaptureIssues(value)).toEqual(["consent_stage_capture_limit_exceeded"]);
  });

  it("caps the number of scopes", () => {
    const scopes = [{ kind: "document", nodes: [] }, ...Array.from({ length: MAX_NOTICE_SCOPES }, () => ({ kind: "frame_inaccessible" }))];
    expect(consentStageCaptureIssues(capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes } })))
      .toEqual(["consent_stage_capture_limit_exceeded"]);
  });

  it("accepts exactly MAX_NOTICE_TREE_NODES nodes and rejects one more, counting shadow DOM", () => {
    const atLimit = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: flatNodes(MAX_NOTICE_TREE_NODES) }] } });
    const over = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: flatNodes(MAX_NOTICE_TREE_NODES + 1) }] } });
    const shadow = capture({
      snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "div", shadowRoot: flatNodes(MAX_NOTICE_TREE_NODES) }] }] },
    });
    expect(consentStageCaptureIssues(atLimit)).toEqual([]);
    expect(consentStageCaptureIssues(over)).toEqual(["consent_stage_capture_limit_exceeded"]);
    expect(consentStageCaptureIssues(shadow)).toEqual(["consent_stage_capture_limit_exceeded"]);
  });

  it("accepts the depth limit and rejects one level deeper", () => {
    const atLimit = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [chain(MAX_NOTICE_DEPTH)] }] } });
    const over = capture({ snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [chain(MAX_NOTICE_DEPTH + 1)] }] } });
    expect(consentStageCaptureIssues(atLimit)).toEqual([]);
    expect(consentStageCaptureIssues(over)).toEqual(["consent_stage_capture_limit_exceeded"]);
  });

  it("caps the number of control nodes and rejects an unknown role", () => {
    const atLimit = capture({ controlNodes: Array.from({ length: MAX_CONSENT_CONTROL_NODES }, () => ({ role: "button", text: "OK" })) });
    const over = capture({ controlNodes: Array.from({ length: MAX_CONSENT_CONTROL_NODES + 1 }, () => ({ role: "button", text: "OK" })) });
    const badRole = capture({ controlNodes: [{ role: "checkbox", text: "Aceptar" }] });
    expect(consentStageCaptureIssues(atLimit)).toEqual([]);
    expect(consentStageCaptureIssues(over)).toEqual(["consent_stage_capture_limit_exceeded"]);
    expect(consentStageCaptureIssues(badRole)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects control text above its limit as a limit, and a control with an extra field", () => {
    const longText = capture({ controlNodes: [{ role: "button", text: "a".repeat(MAX_CONSENT_CONTROL_TEXT_CHARS + 1) }] });
    const extra = capture({ controlNodes: [{ role: "button", text: "Aceptar", href: "https://x.example/" }] });
    expect(consentStageCaptureIssues(longText)).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(extra)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects an unknown save-category state and a non-boolean consent container", () => {
    const badState = capture({ controlNodes: [{ role: "button", text: "Guardar", saveCategoryState: "maybe" }] });
    const badContainer = capture({ controlNodes: [{ role: "button", text: "Aceptar", consentContainer: "yes" }] });
    expect(consentStageCaptureIssues(badState)).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(badContainer)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects a visibility measure with an opacity out of range or a missing box field", () => {
    const badOpacity = capture({
      controlNodes: [{ role: "button", text: "Aceptar", measure: { box: { x: 0, y: 0, width: 1, height: 1 }, opacity: 2, visibility: "visible", centerCovered: false } }],
    });
    const missingBox = capture({
      controlNodes: [{ role: "button", text: "Aceptar", measure: { box: { x: 0, y: 0, width: 1 }, opacity: 1, visibility: "visible", centerCovered: false } }],
    });
    expect(consentStageCaptureIssues(badOpacity)).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(missingBox)).toEqual(["consent_stage_capture_invalid"]);
  });

  it("accepts the closed read-failure form, which keeps the observation without a snapshot or controls", () => {
    expect(consentStageCaptureIssues({ readFailure: "observation_read_failed" })).toEqual([]);
  });

  it("rejects a read failure with an unknown code, or with extra fields mixed into a capture", () => {
    expect(consentStageCaptureIssues({ readFailure: "snapshot_missing" })).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues({ readFailure: "observation_read_failed", snapshot: capture().snapshot }))
      .toEqual(["consent_stage_capture_invalid"]);
  });
});

describe("policyLinks in the consent stage capture (T2b, tarea 3b-5a)", () => {
  const LINK = { href: "https://example.org/politica-de-cookies", text: "Política de cookies", location: "footer" };

  it("accepts a capture without policyLinks (not read) and one with an empty list (no links)", () => {
    expect(consentStageCaptureIssues(capture())).toEqual([]);
    expect(consentStageCaptureIssues(capture({ policyLinks: [] }))).toEqual([]);
  });

  it("accepts absolute http and https candidates with each closed location", () => {
    const links = [
      { ...LINK, location: "notice" },
      { ...LINK, location: "footer" },
      { href: "https://cmp.example.net/policy", text: "Cookies", location: "other" },
      { href: "http://example.org/cookies", text: "", location: "other" },
    ];
    expect(consentStageCaptureIssues(capture({ policyLinks: links }))).toEqual([]);
  });

  it("rejects a link with a query, a fragment or credentials", () => {
    for (const href of [
      "https://example.org/cookies?session=1",
      "https://example.org/cookies#section",
      "https://user:pass@example.org/cookies",
    ]) {
      expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, href }] }))).toEqual(["consent_stage_capture_invalid"]);
    }
  });

  it("rejects a non-http scheme, a relative href and an unknown location", () => {
    expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, href: "javascript:alert(1)" }] }))).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, href: "/politica" }] }))).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, location: "header" }] }))).toEqual(["consent_stage_capture_invalid"]);
  });

  it("rejects extra keys and a non-array value", () => {
    expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, extra: true }] }))).toEqual(["consent_stage_capture_invalid"]);
    expect(consentStageCaptureIssues(capture({ policyLinks: "https://example.org" }))).toEqual(["consent_stage_capture_invalid"]);
  });

  it("enforces the count and length limits with a limit code", () => {
    const tooMany = Array.from({ length: MAX_POLICY_LINK_CANDIDATES + 1 }, () => LINK);
    expect(consentStageCaptureIssues(capture({ policyLinks: tooMany }))).toEqual(["consent_stage_capture_limit_exceeded"]);
    const longHref = `https://example.org/${"a".repeat(MAX_POLICY_LINK_HREF_CHARS)}`;
    expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, href: longHref }] }))).toEqual(["consent_stage_capture_limit_exceeded"]);
    const longText = "x".repeat(MAX_POLICY_LINK_TEXT_CHARS + 1);
    expect(consentStageCaptureIssues(capture({ policyLinks: [{ ...LINK, text: longText }] }))).toEqual(["consent_stage_capture_limit_exceeded"]);
  });
});
