import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useThemePreference } from "./use-theme-preference.js";
import type { ThemeEnvironment } from "./theme-preference.js";

afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe("useThemePreference", () => {
  it("starts from the theme already applied to the document and toggles it with a stored choice", () => {
    const writes: string[] = [];
    const createEnvironment = (): ThemeEnvironment => ({
      cookieHeader: "",
      protocol: "http:",
      systemPrefersLight: false,
      root: document.documentElement,
      writeCookie: (cookie) => writes.push(cookie),
    });
    const { result } = renderHook(() => useThemePreference(createEnvironment));

    expect(result.current.theme).toBe("dark");
    expect(result.current.darkTheme).toBe(true);

    act(() => result.current.toggleTheme());

    expect(result.current.theme).toBe("light");
    expect(result.current.darkTheme).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(writes[0]).toBe("ds-theme=light; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});
