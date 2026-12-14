import { normalizeHostname } from "@desarrolloseguro/core";

/** Returns a normalized HTTP(S) hostname without granting network permission. */
export function safeHostname(urlInput: string): string | null {
  try {
    const url = new URL(urlInput);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return normalizeHostname(url.hostname);
  } catch {
    return null;
  }
}
