import { withAdmin } from "@/modules/auth/session";
import { readBody } from "@/modules/http";
import { clientId, deleteClient, findClient, updateClient, updateClientSchema } from "@/modules/clients/service";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const options = { headers: { "Cache-Control": "no-store" } };

export function GET(request: Request, { params }: Context) {
  return withAdmin(request, async () => Response.json(
    await findClient(clientId((await params).id)), options,
  ));
}

export function PATCH(request: Request, { params }: Context) {
  return withAdmin(request, async () => {
    const id = clientId((await params).id);
    const input = await readBody(request, updateClientSchema);
    return Response.json(await updateClient(id, input), options);
  });
}

export function DELETE(request: Request, { params }: Context) {
  return withAdmin(request, async () => Response.json(
    await deleteClient(clientId((await params).id)), options,
  ));
}
