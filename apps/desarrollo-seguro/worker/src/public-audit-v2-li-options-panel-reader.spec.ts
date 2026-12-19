import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_LI_MAX_RAW_CONTROLS_PER_FRAME,
  readPublicAuditV2LiPanel,
  type PublicAuditV2LiPanelFrame,
  type PublicAuditV2LiPanelPage,
} from "./public-audit-v2-li-options-panel-reader.js";
import type { PublicAuditV2LiRawControl } from "./public-audit-v2-li-options-types.js";

const LI_ROW = "Interés legítimo para medición";
const NO_COLLECT = () => [] as PublicAuditV2LiRawControl[];

/** Página falsa: cada frame devuelve sus controles, o lanza si se indica. */
function fakeFrame(url: string, result: unknown): PublicAuditV2LiPanelFrame {
  return {
    url: () => url,
    evaluate: async () => {
      if (result instanceof Error) throw result;
      return result as never;
    },
  };
}

function fakePage(...frames: PublicAuditV2LiPanelFrame[]): PublicAuditV2LiPanelPage {
  return { frames: () => frames };
}

const MAIN = "https://example.test/";

describe("readPublicAuditV2LiPanel", () => {
  it("measures an active direct option (A1 input)", async () => {
    const page = fakePage(fakeFrame(MAIN, [{ label: "Activar", context: LI_ROW, checked: true }]));
    await expect(readPublicAuditV2LiPanel(page, NO_COLLECT)).resolves.toEqual({
      status: "measured",
      options: [{ semantics: "direct", state: "active" }],
    });
  });

  it("reads the inverted «Me opongo» semantics from the visible state (A3)", async () => {
    const page = fakePage(fakeFrame(MAIN, [{ label: "Me opongo", context: LI_ROW, checked: false }]));
    await expect(readPublicAuditV2LiPanel(page, NO_COLLECT)).resolves.toEqual({
      status: "measured",
      options: [{ semantics: "inverted", state: "active" }],
    });
  });

  it("reports an inactive option without treating unknown controls as options", async () => {
    const page = fakePage(
      fakeFrame(MAIN, [
        { label: "Activar", context: LI_ROW, checked: false },
        { label: "Publicidad", context: "Publicidad personalizada", checked: true },
      ]),
    );
    await expect(readPublicAuditV2LiPanel(page, NO_COLLECT)).resolves.toEqual({
      status: "measured",
      options: [{ semantics: "direct", state: "inactive" }],
    });
  });

  it("is not evaluable when the panel has no legitimate-interest option (A4)", async () => {
    const page = fakePage(fakeFrame(MAIN, [{ label: "Publicidad", context: "Publicidad", checked: true }]));
    await expect(readPublicAuditV2LiPanel(page, NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "no_li_options_visible",
    });
  });

  it("is not evaluable, never inactive, when one option state is unreadable (A4)", async () => {
    const page = fakePage(
      fakeFrame(MAIN, [
        { label: "Activar", context: LI_ROW, checked: false },
        { label: "Activar", context: LI_ROW, checked: null },
      ]),
    );
    await expect(readPublicAuditV2LiPanel(page, NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "state_unreadable",
    });
  });

  it("reports panel_not_found when no http frame or no control exists", async () => {
    await expect(readPublicAuditV2LiPanel(fakePage(), NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "panel_not_found",
    });
    await expect(readPublicAuditV2LiPanel(fakePage(fakeFrame("about:blank", [])), NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "panel_not_found",
    });
    await expect(readPublicAuditV2LiPanel(fakePage(fakeFrame(MAIN, [])), NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "panel_not_found",
    });
  });

  it("fails closed with panel_read_failed when a frame throws, even if another frame is readable", async () => {
    const page = fakePage(
      fakeFrame(MAIN, [{ label: "Activar", context: LI_ROW, checked: true }]),
      fakeFrame("https://cmp.example.test/", new Error("detached")),
    );
    await expect(readPublicAuditV2LiPanel(page, NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "panel_read_failed",
    });
  });

  it("rejects malformed collector output as panel_read_failed", async () => {
    const malformed: unknown[] = [
      "not-an-array",
      [{ label: "Activar", context: LI_ROW }],
      [{ label: 1, context: LI_ROW, checked: true }],
      [{ label: "Activar", context: LI_ROW, checked: "yes" }],
      [null],
    ];
    for (const value of malformed) {
      await expect(readPublicAuditV2LiPanel(fakePage(fakeFrame(MAIN, value)), NO_COLLECT)).resolves.toEqual({
        status: "not_evaluable",
        reason: "panel_read_failed",
      });
    }
  });

  it("rejects a frame with more controls than the reader accepts", async () => {
    const tooMany = Array.from({ length: PUBLIC_AUDIT_V2_LI_MAX_RAW_CONTROLS_PER_FRAME + 1 }, () => ({
      label: "Activar",
      context: LI_ROW,
      checked: true,
    }));
    await expect(readPublicAuditV2LiPanel(fakePage(fakeFrame(MAIN, tooMany)), NO_COLLECT)).resolves.toEqual({
      status: "not_evaluable",
      reason: "panel_read_failed",
    });
  });
});
