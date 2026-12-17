import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Meadow } from "./meadow.js";
import { ANIMATION_START_DELAY_MS } from "./use-deferred-start.js";

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" ? matches : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    onchange: null,
    dispatchEvent: () => false,
  }));
}

describe("Meadow", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders one decorative meadow with grass layers and the hedgehog", () => {
    stubReducedMotion(false);
    const { container } = render(<Meadow />);
    const meadows = container.querySelectorAll(".meadow");
    expect(meadows).toHaveLength(1);
    expect(meadows[0]).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(".grass--back .sway").length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".grass--front .sway")).toHaveLength(0);
    expect(container.querySelectorAll(".hog")).toHaveLength(1);
    expect(container.querySelector(".hog-svg")).toHaveAttribute("viewBox", "40 232 834 540");
  });

  it("keeps the hedgehog still, facing left, at 72 % of the viewport when reduced motion is requested", () => {
    stubReducedMotion(true);
    vi.stubGlobal("innerWidth", 1000);
    const frames = vi.spyOn(window, "requestAnimationFrame");
    const { container } = render(<Meadow />);
    const hog = container.querySelector(".hog");
    expect(hog).toHaveClass("is-left");
    expect(hog).not.toHaveClass("is-walking");
    expect(hog).toHaveStyle({ transform: "translateX(720.0px)" });
    expect(frames).not.toHaveBeenCalled();
  });

  it("starts the animation after load and walks with requestAnimationFrame", () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    const { container } = render(<Meadow />);
    const meadow = container.querySelector(".meadow");
    expect(meadow).not.toHaveClass("is-animated");
    expect(frames).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(ANIMATION_START_DELAY_MS);
    });
    expect(meadow).toHaveClass("is-animated");
    act(() => frames.shift()?.(0));
    act(() => frames.shift()?.(100));
    expect(container.querySelector(".hog")).toHaveClass("is-walking");
    vi.useRealTimers();
  });

  it("never starts the sway or the walk when reduced motion is requested", () => {
    vi.useFakeTimers();
    stubReducedMotion(true);
    const { container } = render(<Meadow />);
    act(() => {
      vi.advanceTimersByTime(ANIMATION_START_DELAY_MS * 2);
    });
    expect(container.querySelector(".meadow")).not.toHaveClass("is-animated");
    vi.useRealTimers();
  });
});
