export type ApiErrorCode =
  | "NETWORK"
  | "TIMEOUT"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "DUPLICATE"
  | "SERVER"
  | "VALIDATION"
  | "UNKNOWN";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;
  readonly serverCode?: string;
  readonly body?: unknown;

  constructor(
    code: ApiErrorCode,
    message: string,
    opts?: { status?: number; serverCode?: string; body?: unknown },
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = opts?.status;
    this.serverCode = opts?.serverCode;
    this.body = opts?.body;
  }
}

export function isDuplicateError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.code === "DUPLICATE";
}

export function isAuthError(err: unknown): err is ApiError {
  return (
    err instanceof ApiError &&
    (err.code === "UNAUTHORIZED" || err.code === "FORBIDDEN")
  );
}
