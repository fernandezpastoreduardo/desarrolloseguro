import { useMemo, useState } from "react";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { holdStageFloor, type StageFloor } from "./hold-stage-floor.js";

/** Devuelve el trabajo con el avance monótono aplicado; la memoria vive solo mientras la página está montada. */
export function useHeldJob(job: PublicAuditV2Job | null): PublicAuditV2Job | null {
  const [floor, setFloor] = useState<StageFloor>(null);
  const held = useMemo(() => (job === null ? null : holdStageFloor(floor, job)), [floor, job]);
  // Ajuste de estado durante el render (patrón de React): solo se escribe cuando el máximo visto cambia.
  if (held !== null && held.floor !== floor) setFloor(held.floor);
  return held === null ? null : held.job;
}
