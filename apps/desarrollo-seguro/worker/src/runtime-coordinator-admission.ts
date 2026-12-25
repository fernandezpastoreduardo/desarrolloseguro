/**
 * Reparto de los slots del coordinador. `shared`: observación de navegador sin medición de rendimiento. `exclusive`:
 * todo lo demás (rendimiento, sondas de red y V1), que no convive con ninguna otra ejecución.
 */
export type RuntimeCoordinatorRequestKind = "shared" | "exclusive";

/** Mientras una petición exclusiva siga reintentando (cada 500 ms) no entran compartidas nuevas. */
const EXCLUSIVE_RESERVATION_MS = 2_000;

export type RuntimeCoordinatorAdmission = {
  readonly active: number;
  /** Ocupa un slot y devuelve `true`, o `false` si el llamador debe responder «ocupado». */
  tryAcquire(kind: RuntimeCoordinatorRequestKind): boolean;
  release(kind: RuntimeCoordinatorRequestKind): void;
};

export function createRuntimeCoordinatorAdmission(
  maxActive: number,
  now: () => number = () => performance.now(),
): RuntimeCoordinatorAdmission {
  let active = 0;
  let exclusiveRunning = false;
  let reservedUntil = 0;
  return {
    get active() {
      return active;
    },
    tryAcquire(kind) {
      if (kind === "exclusive") {
        if (active > 0) {
          reservedUntil = now() + EXCLUSIVE_RESERVATION_MS;
          return false;
        }
        exclusiveRunning = true;
        reservedUntil = 0;
      } else if (exclusiveRunning || active >= maxActive || now() < reservedUntil) {
        return false;
      }
      active += 1;
      return true;
    },
    release(kind) {
      active -= 1;
      if (kind === "exclusive") exclusiveRunning = false;
    },
  };
}
