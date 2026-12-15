import { withAdmin } from "@/modules/auth/session";
import { readBody } from "@/modules/http";
import { createPlan, createPlanSchema, listPlans } from "@/modules/plans/service";

export const runtime = "nodejs";

export function GET(request: Request) {
  return withAdmin(request, async () => Response.json(await listPlans(), {
    headers: { "Cache-Control": "no-store" },
  }));
}

export function POST(request: Request) {
  return withAdmin(request, async () => Response.json(
    await createPlan(await readBody(request, createPlanSchema)),
    { status: 201, headers: { "Cache-Control": "no-store" } },
  ));
}
