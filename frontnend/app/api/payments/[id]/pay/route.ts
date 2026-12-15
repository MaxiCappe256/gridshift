import { withAdmin } from "@/modules/auth/session";
import { markAsPaid, paymentId } from "@/modules/payments/service";

export const runtime = "nodejs";

export function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async () => Response.json(await markAsPaid(paymentId((await params).id)), {
    headers: { "Cache-Control": "no-store" },
  }));
}
