import "server-only";
import { getDb } from "@/lib/prisma";
import { ApiError } from "@/modules/http";
import { businessDate } from "./calendar";

export async function generateMonthlyDebts(now = new Date()) {
  const { month, year, day } = businessDate(now);
  // Legacy billing runs only on the first business-calendar day.
  if (day !== 1) return { month, year, created: 0, existing: 0 };
  return getDb().$transaction(async tx => {
    // Serialize invocations even before this period has any rows to lock.
    await tx.$executeRaw`LOCK TABLE payments IN SHARE ROW EXCLUSIVE MODE`;
    const clients = await tx.client.findMany({ select: { id: true, planAmount: true } });
    const existing = await tx.payment.findMany({
      where: { month, year, clientId: { in: clients.map(client => client.id) } },
      select: { clientId: true },
    });
    const seen = new Set<number>();
    for (const payment of existing) {
      if (payment.clientId === null || seen.has(payment.clientId)) {
        throw new ApiError(409, "Existing duplicate monthly debts require reconciliation");
      }
      seen.add(payment.clientId);
    }
    const missing = clients.filter(client => !seen.has(client.id));
    if (missing.length) {
      await tx.payment.createMany({ data: missing.map(client => ({
        clientId: client.id, month, year, amount: client.planAmount,
      })) });
    }
    return { month, year, created: missing.length, existing: seen.size };
  });
}
