import { timingSafeEqual } from "node:crypto";
import { generateMonthlyDebts } from "@/modules/payments/monthly-debts";
import { ApiError, handleApi } from "@/modules/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function GET(request: Request) {
  return handleApi(async () => {
    if (!authorized(request)) throw new ApiError(401, "Unauthorized");
    return Response.json(await generateMonthlyDebts(), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
