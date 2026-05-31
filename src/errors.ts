/**
 * A user-facing error. Thrown anywhere in the CLI and rendered once at the top
 * level with a non-zero exit code. Use this for "expected" failures (bad args,
 * missing files, API errors) rather than letting raw stack traces leak.
 */
export class CliError extends Error {
  override readonly name = 'CliError';
}

export function fail(message: string): never {
  throw new CliError(message);
}

interface GoogleApiErrorShape {
  response?: {
    data?: {
      error?: {
        code?: number;
        status?: string;
        message?: string;
        errors?: Array<{ message?: string }>;
      };
    };
  };
  message?: string;
}

/** Extract the HTTP-ish status code from a googleapis error, if present. */
export function apiErrorCode(err: unknown): number | undefined {
  return (err as GoogleApiErrorShape)?.response?.data?.error?.code;
}

/** Turn a googleapis error into a single readable line. */
export function describeApiError(err: unknown): string {
  const apiErr = (err as GoogleApiErrorShape)?.response?.data?.error;
  if (apiErr) {
    const detail =
      apiErr.errors
        ?.map((e) => e.message)
        .filter(Boolean)
        .join('; ') ||
      apiErr.message ||
      '';
    return `${apiErr.code ?? ''} ${apiErr.status ?? ''}: ${detail}`.trim();
  }
  if (err instanceof Error) return err.message;
  return String(err);
}
