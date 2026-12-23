import { withAdmin } from "@/modules/auth/session";
import { readBody } from "@/modules/http";
import { createClient, createClientSchema, findClients } from "@/modules/clients/service";

export const runtime = "nodejs";

export function GET(request: Request) {
  return withAdmin(request, async () => Response.json(await findClients(), {
    headers: { "Cache-Control": "no-store" },
  }));
}

export function POST(request: Request) {
  return withAdmin(request, async () => Response.json(
    await createClient(await readBody(request, createClientSchema)),
    { status: 201, headers: { "Cache-Control": "no-store" } },
  ));
}
