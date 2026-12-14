import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRevealOnView } from "./use-reveal-on-view.js";

function RevealProbe() {
  const { ref, isVisible } = useRevealOnView<HTMLDivElement>();
  return <div ref={ref} data-testid="probe" data-visible={isVisible} />;
}

describe("useRevealOnView", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("reveals once the observed element intersects and disconnects", () => {
    let callback: IntersectionObserverCallback | undefined;
    let options: IntersectionObserverInit | undefined;
    const disconnect = vi.fn();
    const observe = vi.fn();
    class MockIntersectionObserver {
      constructor(next: IntersectionObserverCallback, observerOptions?: IntersectionObserverInit) {
        callback = next;
        options = observerOptions;
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
      takeRecords = vi.fn();
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    render(<RevealProbe />);

    expect(screen.getByTestId("probe")).toHaveAttribute("data-visible", "false");
    expect(options).toEqual({ threshold: 0.25 });
    expect(observe).toHaveBeenCalledWith(screen.getByTestId("probe"));
    act(() => callback?.([{ isIntersecting: true } as IntersectionObserverEntry] as IntersectionObserverEntry[], {} as IntersectionObserver));

    expect(screen.getByTestId("probe")).toHaveAttribute("data-visible", "true");
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("shows immediately when IntersectionObserver is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<RevealProbe />);
    expect(screen.getByTestId("probe")).toHaveAttribute("data-visible", "true");
  });

  it("disconnects the observer when the observed element unmounts", () => {
    const disconnect = vi.fn();
    class MockIntersectionObserver {
      observe = vi.fn();
      disconnect = disconnect;
      unobserve = vi.fn();
      takeRecords = vi.fn();
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
    const { unmount } = render(<RevealProbe />);
    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
