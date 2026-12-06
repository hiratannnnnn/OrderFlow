export type ErrorDetails = Readonly<Record<string, unknown>>;

export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: ErrorDetails | undefined;

  constructor(options: {
    code: string;
    message: string;
    status: number;
    details?: ErrorDetails;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AppError";
    this.code = options.code;
    this.status = options.status;
    this.details = options.details;
  }
}

export type PublicErrorPayload = Readonly<{
  error: {
    code: string;
    message: string;
    request_id: string;
    details?: ErrorDetails;
  };
}>;

export function toPublicError(
  error: unknown,
  requestId: string,
): {
  payload: PublicErrorPayload;
  status: number;
} {
  if (error instanceof AppError) {
    return {
      payload: {
        error: {
          code: error.code,
          message: error.message,
          request_id: requestId,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
      status: error.status,
    };
  }

  return {
    payload: {
      error: {
        code: "INTERNAL_ERROR",
        message: "予期しないエラーが発生しました。",
        request_id: requestId,
      },
    },
    status: 500,
  };
}
