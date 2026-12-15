import { withAdmin } from "@/modules/auth/session";
import { readBody } from "@/modules/http";
import { findPlan, planId, updatePlan, updatePlanSchema } from "@/modules/plans/service";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, context: Context) {
  return withAdmin(request, async () => Response.json(
    await findPlan(planId((await context.params).id)),
    { headers: { "Cache-Control": "no-store" } },
  ));
}

export function PATCH(request: Request, context: Context) {
  return withAdmin(request, async () => {
    const id = planId((await context.params).id);
    const data = await readBody(request, updatePlanSchema);
    return Response.json(await updatePlan(id, data), { headers: { "Cache-Control": "no-store" } });
  });
}
