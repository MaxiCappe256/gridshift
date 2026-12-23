import "server-only";
import { z } from "zod";

const errors = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  500: "Internal Server Error",
};

export class ApiError extends Error {
  constructor(
    readonly status: keyof typeof errors,
    readonly details: string | string[],
  ) {
    super(errors[status]);
  }
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, ["JSON inválido"]);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues.map((issue) => issue.message));
  }
  return parsed.data;
}

export async function handleApi(action: () => Promise<Response>): Promise<Response> {
  try {
    return await action();
  } catch (error) {
    // Never put credentials, JWT details or database diagnostics in the response.
    const failure = error instanceof ApiError
      ? error
      : new ApiError(500, "Error interno del servidor");
    const { status, details } = failure;
    return Response.json(
      { statusCode: status, error: errors[status], message: details },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
