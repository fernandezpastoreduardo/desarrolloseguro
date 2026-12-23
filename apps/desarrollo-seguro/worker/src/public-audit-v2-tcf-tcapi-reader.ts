/**
 * Puerto de lectura de `__tcfapi` (CMP API v2) para la cadena tras una acción del usuario. Usa solo `addEventListener`
 * y `removeEventListener`; `getTCData` queda obsoleto y no se usa. No está conectado al flujo del navegador: se
 * recibe `api` y los temporizadores por inyección, para probarlo sin navegador.
 */

export const PUBLIC_AUDIT_V2_TCF_API_VERSION = 2;

export type PublicAuditV2TcfApiReason =
  | "api_missing"
  | "api_error"
  | "timeout"
  | "unsuccessful"
  | "invalid_tc_data"
  | "cmp_error"
  | "no_tc_string";

export type PublicAuditV2TcfApiCallback = (tcData: unknown, success: boolean) => void;

export type PublicAuditV2TcfApiFunction = (
  command: "addEventListener" | "removeEventListener",
  version: number,
  callback: PublicAuditV2TcfApiCallback,
  parameter?: unknown,
) => void;

export interface PublicAuditV2TcfTimers {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export type PublicAuditV2TcfApiReadResult =
  /**
   * `gdprApplies` se devuelve solo como dato informativo (dictamen 21, L5): `null` si el CMP no lo informó o el
   * valor no es booleano. Nunca determina el estado ni excluye la evaluación.
   */
  | { readonly status: "read"; readonly tcString: string; readonly gdprApplies: boolean | null }
  | { readonly status: "not_evaluable"; readonly reason: PublicAuditV2TcfApiReason };

const USER_ACTION_COMPLETE = "useractioncomplete";

/**
 * Espera a `useractioncomplete` y devuelve la cadena TC registrada. Cualquier otra situación (API ausente o con error,
 * tiempo agotado, CMP con error, GDPR no aplicable, cadena ausente) es «not_evaluable» con su motivo.
 * No registra la cadena ni la incluye en los motivos.
 */
export function readPublicAuditV2TcfUserActionString(
  api: unknown,
  timers: PublicAuditV2TcfTimers,
  timeoutMs: number,
): Promise<PublicAuditV2TcfApiReadResult> {
  if (typeof api !== "function") {
    return Promise.resolve({ status: "not_evaluable", reason: "api_missing" });
  }
  const tcfApi = api as PublicAuditV2TcfApiFunction;

  return new Promise<PublicAuditV2TcfApiReadResult>((resolve) => {
    let settled = false;
    let listenerId: unknown = undefined;
    let timer: unknown = undefined;

    const finish = (result: PublicAuditV2TcfApiReadResult): void => {
      if (settled) return;
      settled = true;
      timers.clear(timer);
      if (listenerId !== undefined) {
        try {
          tcfApi("removeEventListener", PUBLIC_AUDIT_V2_TCF_API_VERSION, () => undefined, listenerId);
        } catch {
          // La lectura ya tiene resultado; un fallo al retirar el listener no debe alterarlo ni propagarse al CMP.
        }
      }
      resolve(result);
    };

    const fail = (reason: PublicAuditV2TcfApiReason): void => finish({ status: "not_evaluable", reason });

    const onTcData: PublicAuditV2TcfApiCallback = (tcData, success) => {
      if (settled) return;
      if (!success) return fail("unsuccessful");
      if (typeof tcData !== "object" || tcData === null) return fail("invalid_tc_data");
      const data = tcData as Record<string, unknown>;
      if (data.listenerId !== undefined) listenerId = data.listenerId;
      if (data.cmpStatus === "error") return fail("cmp_error");
      if (data.eventStatus !== USER_ACTION_COMPLETE) return;
      if (typeof data.tcString !== "string") return fail("no_tc_string");
      const gdprApplies = typeof data.gdprApplies === "boolean" ? data.gdprApplies : null;
      finish({ status: "read", tcString: data.tcString, gdprApplies });
    };

    timer = timers.set(() => fail("timeout"), timeoutMs);
    try {
      tcfApi("addEventListener", PUBLIC_AUDIT_V2_TCF_API_VERSION, onTcData);
    } catch {
      // El motivo no incluye el error original: puede contener datos del propio CMP.
      fail("api_error");
    }
  });
}
