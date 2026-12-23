import { login, loginSchema } from "@/modules/auth/session";
import { handleApi, readBody } from "@/modules/http";

export const runtime = "nodejs";

export function POST(request: Request) {
  return handleApi(async () => {
    const credentials = await readBody(request, loginSchema);
    return Response.json(await login(credentials), {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  });
}
