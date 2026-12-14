export type InternalExceptionDiagnostic = {
  name: string;
  message: string;
  stack?: string;
  code?: string;
  cause?: InternalExceptionDiagnostic;
};

const MAX_NAME_CHARS = 120;
const MAX_MESSAGE_CHARS = 1_200;
const MAX_STACK_CHARS = 4_000;
const MAX_CAUSE_DEPTH = 4;

/** Captures bounded Error details for internal logs without serializing arbitrary objects. */
export function captureInternalException(
  error: unknown,
  depth = 0,
): InternalExceptionDiagnostic {
  if (!(error instanceof Error)) {
    return {
      name: typeof error === "string" ? "NonErrorString" : "NonErrorValue",
      message: typeof error === "string" ? truncate(error, MAX_MESSAGE_CHARS) : typeof error,
    };
  }

  const diagnostic: InternalExceptionDiagnostic = {
    name: truncate(error.name || "Error", MAX_NAME_CHARS),
    message: truncate(error.message || "", MAX_MESSAGE_CHARS),
  };
  if (typeof error.stack === "string") diagnostic.stack = truncate(error.stack, MAX_STACK_CHARS);
  const code = getErrorCode(error);
  if (code) diagnostic.code = code;
  if (depth < MAX_CAUSE_DEPTH && "cause" in error && error.cause !== undefined) {
    diagnostic.cause = captureInternalException(error.cause, depth + 1);
  }
  return diagnostic;
}

function getErrorCode(error: Error): string | undefined {
  if (!("code" in error)) return undefined;
  const code: unknown = error.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,64}$/u.test(code) ? code : undefined;
}

function truncate(value: string, maximum: number): string {
  return value.length <= maximum ? value : `${value.slice(0, maximum)}…`;
}
