import { afterEach, describe, expect, it, vi } from "vitest";
import { clickInformationNoticeDismissal, inspectInformationNoticeDismissal } from "./privacy-information-notice-dismissal.js";

afterEach(() => vi.unstubAllGlobals());

describe("information notice dismissal", () => {
  it("recognizes and clicks Entendido only inside a privacy-linked dialog", async () => {
    const body = {};
    const link = new FakeElement("A", "Privacidad", { href: "/privacidad" });
    const dialog = new FakeElement("DIV", "", { role: "dialog" });
    dialog.parentElement = body;
    dialog.querySelectorAll = () => [link as unknown as Element];
    const button = new FakeElement("BUTTON", "Entendido", {});
    button.parentElement = dialog;
    const click = vi.fn(async () => undefined);
    const page = {
      locator: vi.fn(() => ({
        evaluateAll: vi.fn(async (callback: (elements: Element[]) => unknown) => callback([button as unknown as Element])),
        nth: vi.fn(() => ({ click })),
      })),
    };
    vi.stubGlobal("HTMLElement", FakeElement);
    vi.stubGlobal("HTMLInputElement", class extends FakeElement {});
    vi.stubGlobal("getComputedStyle", () => ({ display: "block", visibility: "visible", opacity: "1" }));
    vi.stubGlobal("document", { body });

    const control = await inspectInformationNoticeDismissal(page as never);
    expect(control).toMatchObject({ index: 0, safeToClick: true });
    expect(await clickInformationNoticeDismissal(page as never, control!)).toBe(true);
    expect(click).toHaveBeenCalledOnce();
  });

  it("does not recognize the label without the notice context and privacy link", async () => {
    const button = new FakeElement("BUTTON", "Entendido", {});
    const body = {};
    button.parentElement = body;
    const page = { locator: vi.fn(() => ({ evaluateAll: vi.fn(async (callback: (elements: Element[]) => unknown) => callback([button as unknown as Element])) })) };
    vi.stubGlobal("HTMLElement", FakeElement);
    vi.stubGlobal("HTMLInputElement", class extends FakeElement {});
    vi.stubGlobal("getComputedStyle", () => ({ display: "block", visibility: "visible", opacity: "1" }));
    vi.stubGlobal("document", { body });

    expect(await inspectInformationNoticeDismissal(page as never)).toBeNull();
  });
});

class FakeElement {
  parentElement: object | null = null;
  querySelectorAll: () => Element[] = () => [];
  readonly hidden = false;
  readonly tagName: string;
  readonly innerText: string;

  constructor(tagName: string, text: string, private readonly attributes: Record<string, string>) {
    this.tagName = tagName;
    this.innerText = text;
  }

  get textContent(): string { return this.innerText; }
  getBoundingClientRect(): DOMRect { return { width: 20, height: 20 } as DOMRect; }
  getAttribute(name: string): string | null { return this.attributes[name] ?? null; }
  closest(): null { return null; }
}
