export const MAX_PHASE_SNAPSHOT_NAMES = 50;

export type PrivacyBrowserStateSnapshot = {
  capturedAtMs: number;
  cookies: Array<{ name: string; domain: string; secure: boolean; httpOnly: boolean }>;
  storageKeys: Array<{
    name: string;
    domain: string;
    kind: "local" | "session" | "indexeddb" | "cache" | "window-name";
  }>;
  cookieReadComplete: boolean;
  storageReadComplete: boolean;
};

export function limitPhaseSnapshot(snapshot: PrivacyBrowserStateSnapshot): PrivacyBrowserStateSnapshot {
  return {
    ...snapshot,
    cookies: snapshot.cookies.slice(0, MAX_PHASE_SNAPSHOT_NAMES),
    storageKeys: snapshot.storageKeys.slice(0, MAX_PHASE_SNAPSHOT_NAMES),
    cookieReadComplete: snapshot.cookieReadComplete && snapshot.cookies.length <= MAX_PHASE_SNAPSHOT_NAMES,
    storageReadComplete: snapshot.storageReadComplete && snapshot.storageKeys.length <= MAX_PHASE_SNAPSHOT_NAMES,
  };
}
