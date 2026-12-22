import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MANUAL_SCROLL_GRACE_MS, useFollowActiveStage } from "./use-follow-active-stage.js";

function Harness({ stage }: { stage: string | null }) {
  const ref = useRef<HTMLOListElement>(null);
  useFollowActiveStage(ref, stage);
  return (
    <ol ref={ref}>
      <li data-stage="a" aria-current={stage === "a" ? "step" : undefined}><button type="button">uno</button></li>
      <li data-stage="b" aria-current={stage === "b" ? "step" : undefined}>dos</li>
      <li data-stage="c" aria-current={stage === "c" ? "step" : undefined}>tres</li>
    </ol>
  );
}

describe("useFollowActiveStage", () => {
  const scrollIntoView = vi.fn();
  let reduced = false;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T10:00:00Z"));
    scrollIntoView.mockReset();
    reduced = false;
    Element.prototype.scrollIntoView = scrollIntoView;
    window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("does not scroll on the first paint", () => {
    render(<Harness stage="a" />);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls the new active stage into view when it changes", () => {
    const { rerender } = render(<Harness stage="a" />);
    rerender(<Harness stage="b" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });
    expect(scrollIntoView.mock.contexts[0]).toBe(document.querySelector("[data-stage='b']"));
  });

  it("does not scroll again if the stage does not change", () => {
    const { rerender } = render(<Harness stage="a" />);
    rerender(<Harness stage="b" />);
    rerender(<Harness stage="b" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("skips the scroll after a recent manual scroll and follows again later", () => {
    const { rerender } = render(<Harness stage="a" />);
    act(() => { window.dispatchEvent(new Event("wheel")); });
    rerender(<Harness stage="b" />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + MANUAL_SCROLL_GRACE_MS + 1);
    rerender(<Harness stage="c" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("counts touch and scroll keys as manual scroll but not other keys", () => {
    const { rerender } = render(<Harness stage="a" />);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })); });
    rerender(<Harness stage="b" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown" })); });
    rerender(<Harness stage="c" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + MANUAL_SCROLL_GRACE_MS + 1);
    act(() => { window.dispatchEvent(new Event("touchmove")); });
    rerender(<Harness stage="a" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("uses instant behavior with prefers-reduced-motion: reduce", () => {
    reduced = true;
    const { rerender } = render(<Harness stage="a" />);
    rerender(<Harness stage="b" />);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "auto" });
  });

  it("never moves the keyboard focus", () => {
    const { rerender, getByRole } = render(<Harness stage="a" />);
    const button = getByRole("button");
    button.focus();
    rerender(<Harness stage="b" />);
    expect(document.activeElement).toBe(button);
  });

  it("does nothing when there is no active stage", () => {
    const { rerender } = render(<Harness stage="a" />);
    rerender(<Harness stage={null} />);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
