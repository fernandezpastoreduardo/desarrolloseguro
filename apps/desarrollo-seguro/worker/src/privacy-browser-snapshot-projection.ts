import type { PrivacyBrowserFlowObservation } from "./privacy-browser-observer.js";

export type RawPrivacyCookie = {
  name: string;
  domain: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite?: string;
  expires?: number;
};

export type RawStorageEntry = {
  name: string;
  kind: PrivacyBrowserFlowObservation["storageKeysAfterChoice"][number]["kind"];
};

export type RawStorageFrame = {
  domain: string;
  entries: RawStorageEntry[];
  complete: boolean;
};

export function projectOrdinaryCookies(
  cookies: RawPrivacyCookie[],
  maxNames: number,
): { items: PrivacyBrowserFlowObservation["cookiesAfterChoice"]; complete: boolean } {
  return {
    items: cookies.slice(0, maxNames).map(({ name, domain, secure, httpOnly }) => ({
      name: safePrivacySnapshotName(name),
      domain: safePrivacySnapshotName(domain.replace(/^\./u, "").toLowerCase()),
      secure,
      httpOnly,
    })).filter(({ name, domain }) => name !== "" && domain !== ""),
    complete: cookies.length <= maxNames,
  };
}

export function projectPolicyLinkCookies(
  cookies: RawPrivacyCookie[],
  maxNames: number,
): {
  items: NonNullable<import("@desarrolloseguro/core").FirstEntryPolicyLinkVisit["afterNavigation"]>["cookies"];
  complete: boolean;
} {
  return {
    items: cookies.slice(0, maxNames).map((cookie) => {
      const sameSite: "Strict" | "Lax" | "None" | "unspecified" = cookie.sameSite === "Strict" || cookie.sameSite === "Lax" || cookie.sameSite === "None"
        ? cookie.sameSite
        : "unspecified" as const;
      const expiresAtUnixSeconds = typeof cookie.expires === "number" && Number.isSafeInteger(cookie.expires) && cookie.expires > 0
        ? cookie.expires
        : null;
      return {
        name: safePrivacySnapshotName(cookie.name),
        domain: safePrivacySnapshotName(cookie.domain.replace(/^\.+/u, "").toLowerCase()),
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        sameSite,
        expiresAtUnixSeconds,
      };
    }).filter(({ name, domain }) => name !== "" && domain !== ""),
    complete: cookies.length <= maxNames,
  };
}

export function projectStorageFrames(
  frames: RawStorageFrame[],
  maxNames: number,
  initialComplete = true,
): { items: PrivacyBrowserFlowObservation["storageKeysAfterChoice"]; complete: boolean } {
  const items = frames.flatMap(({ domain, entries }) => entries.map(({ name, kind }) => ({
    name: safePrivacySnapshotName(name),
    domain: safePrivacySnapshotName(domain),
    kind,
  })).filter(({ name, domain }) => name !== "" && domain !== ""));
  const sourceComplete = initialComplete && frames.every(({ complete }) => complete);
  return {
    items: items.slice(0, maxNames),
    complete: sourceComplete && items.length <= maxNames,
  };
}

export function safePrivacySnapshotName(value: string): string {
  return value.length <= 100 && /^[\p{L}\p{N}_.:@+-]+$/u.test(value) ? value : "";
}
