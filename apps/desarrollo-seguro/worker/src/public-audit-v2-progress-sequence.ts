import {
  isPublicAuditV2ProgressCode,
  PUBLIC_AUDIT_V2_PROGRESS_STAGES,
  publicAuditV2ProgressStageIndex,
  type PublicAuditV2ProgressCode,
  type PublicAuditV2ProgressStage,
} from "@desarrolloseguro/core";

/** Destino del progreso: el consumidor del worker publica cada evento tal cual llega. */
export type PublicAuditV2ProgressSink = (progress: { stage: string; code: string }) => void;

/**
 * Emisor del progreso de un análisis V2. Garantiza, antes de publicar, el orden canónico del vocabulario de core:
 * - una fase solo se abre (`started`) cuando todas las anteriores tienen resultado;
 * - una fase abierta se cierra con un único resultado (`completed`, `partial`, `unavailable` o `failed`);
 * - `unavailable` puede darse sin `started` para una fase que el procesador no ejecuta;
 * - nunca se retrocede ni se salta una fase.
 * Una violación lanza un error cerrado: un orden roto es un fallo de programación y no se oculta.
 */
export type PublicAuditV2ProgressSequence = {
  emit(stage: PublicAuditV2ProgressStage, code: PublicAuditV2ProgressCode): void;
  /** Fase abierta (con `started` y sin resultado), si la hay. */
  openStage(): PublicAuditV2ProgressStage | undefined;
  /** `true` cuando las siete fases tienen resultado. */
  isComplete(): boolean;
};

export const PUBLIC_AUDIT_V2_PROGRESS_SEQUENCE_ERROR = "public_audit_v2_progress_sequence_invalid" as const;

/** Violación del orden del progreso. Es un error de programación: los procesadores lo dejan pasar sin convertirlo en fallo del informe. */
export class PublicAuditV2ProgressSequenceError extends Error {
  constructor() {
    super(PUBLIC_AUDIT_V2_PROGRESS_SEQUENCE_ERROR);
    this.name = "PublicAuditV2ProgressSequenceError";
  }
}

/** Cierra con `failed` la fase abierta, si la hay: lo usan los procesadores al fallar tras abrir una fase. */
export function failOpenProgressPhase(progress: PublicAuditV2ProgressSequence): void {
  const open = progress.openStage();
  if (open !== undefined) progress.emit(open, "failed");
}

export function createPublicAuditV2ProgressSequence(sink: PublicAuditV2ProgressSink): PublicAuditV2ProgressSequence {
  let finished = 0;
  let open: PublicAuditV2ProgressStage | undefined;
  return {
    emit(stage, code) {
      const index = publicAuditV2ProgressStageIndex(stage);
      if (!isPublicAuditV2ProgressCode(code)) throw new PublicAuditV2ProgressSequenceError();
      if (code === "started") {
        if (open !== undefined || index !== finished) throw new PublicAuditV2ProgressSequenceError();
        open = stage;
      } else if (open === stage) {
        open = undefined;
        finished += 1;
      } else if (code === "unavailable" && open === undefined && index === finished) {
        finished += 1;
      } else {
        throw new PublicAuditV2ProgressSequenceError();
      }
      sink({ stage, code });
    },
    openStage: () => open,
    isComplete: () => finished === PUBLIC_AUDIT_V2_PROGRESS_STAGES.length,
  };
}
