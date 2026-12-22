// Tipos de scripts/e2e-port.mjs para los módulos TypeScript del paquete (el paquete no incluye @types/node).
export declare function parseE2ePort(raw: string | undefined): number | null;
export declare function findFreePort(): Promise<number>;
export declare function ensureE2ePort(
  env?: Record<string, string | undefined>,
  options?: { findPort?: () => Promise<number> },
): Promise<number>;
