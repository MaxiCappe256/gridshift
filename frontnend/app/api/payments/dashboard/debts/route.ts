import { withAdmin } from "@/modules/auth/session";
import { debtDashboard, debtQuery } from "@/modules/payments/service";

export const runtime = "nodejs";

export function GET(request: Request) {
  return withAdmin(request, async () => Response.json(await debtDashboard(debtQuery(request.url)), {
    headers: { "Cache-Control": "no-store" },
  }));
}
