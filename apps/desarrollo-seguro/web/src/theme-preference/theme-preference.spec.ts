import { describe, expect, it } from "vitest";
import {
  buildThemeCookieWrites,
  readSavedTheme,
  readThemeCookieValues,
} from "./theme-cookie.js";
import {
  applyThemeToRoot,
  chooseTheme,
  initializeTheme,
  nextTheme,
  readAppliedTheme,
  type ThemeEnvironment,
  type ThemeRoot,
} from "./theme-preference.js";

function makeRoot(theme?: string): ThemeRoot {
  return { dataset: theme === undefined ? {} : { theme } };
}

function makeEnvironment(overrides: Partial<ThemeEnvironment> = {}) {
  const writes: string[] = [];
  const environment: ThemeEnvironment = {
    cookieHeader: "",
    protocol: "http:",
    systemPrefersLight: false,
    root: makeRoot(),
    writeCookie: (cookie) => writes.push(cookie),
    ...overrides,
  };
  return { environment, writes };
}

describe("theme cookie reading", () => {
  it("ignores other cookies and invalid values", () => {
    expect(readThemeCookieValues("a=1; ds-theme=light; ds-theme=blue; x=ds-theme=dark")).toEqual(["light"]);
  });

  it("ignores malformed encodings instead of throwing", () => {
    expect(readThemeCookieValues("ds-theme=%E0%A4%A")).toEqual([]);
  });

  it("returns the saved theme when every valid occurrence agrees", () => {
    expect(readSavedTheme("ds-theme=dark; other=1; ds-theme=dark")).toBe("dark");
  });

  it("treats contradictory valid occurrences as no preference", () => {
    expect(readSavedTheme("ds-theme=dark; ds-theme=light")).toBeNull();
  });

  it("treats absent or invalid cookies as no preference", () => {
    expect(readSavedTheme("")).toBeNull();
    expect(readSavedTheme("ds-theme=sepia")).toBeNull();
  });
});

describe("initial theme", () => {
  it("defaults to dark without cookie and without light system preference", () => {
    const { environment, writes } = makeEnvironment();
    expect(initializeTheme(environment)).toBe("dark");
    expect(environment.root).toEqual({ dataset: {} });
    expect(writes).toEqual([]);
  });

  it("follows a light system preference when there is no cookie (D8)", () => {
    const { environment, writes } = makeEnvironment({ systemPrefersLight: true });
    expect(initializeTheme(environment)).toBe("light");
    expect(environment.root.dataset.theme).toBe("light");
    expect(writes).toEqual([]);
  });

  it("gives an explicit cookie priority over the system preference", () => {
    const { environment } = makeEnvironment({ cookieHeader: "ds-theme=dark", systemPrefersLight: true });
    expect(initializeTheme(environment)).toBe("dark");
    expect(environment.root.dataset.theme).toBeUndefined();
  });

  it("uses the system preference when cookie values contradict each other", () => {
    const { environment } = makeEnvironment({
      cookieHeader: "ds-theme=dark; ds-theme=light",
      systemPrefersLight: true,
    });
    expect(initializeTheme(environment)).toBe("light");
  });
});

describe("applying and choosing a theme", () => {
  it("marks light explicitly and removes the attribute for dark", () => {
    const light = makeRoot();
    applyThemeToRoot(light, "light");
    expect(light.dataset.theme).toBe("light");
    applyThemeToRoot(light, "dark");
    expect(light.dataset.theme).toBeUndefined();
  });

  it("reads the applied theme back, with dark as default", () => {
    expect(readAppliedTheme(makeRoot())).toBe("dark");
    expect(readAppliedTheme(makeRoot("light"))).toBe("light");
  });

  it("toggles between the two themes", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
  });

  it("writes the shared path cookie and expires the legacy one on explicit choice", () => {
    const { environment, writes } = makeEnvironment({ protocol: "https:" });
    chooseTheme(environment, "light");
    expect(environment.root.dataset.theme).toBe("light");
    expect(writes).toEqual([
      "ds-theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
      "ds-theme=; Path=/desarrollo-seguro; Max-Age=0; SameSite=Lax; Secure",
    ]);
  });

  it("omits Secure on http", () => {
    expect(buildThemeCookieWrites("dark", "http:")[0]).toBe(
      "ds-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });
});
