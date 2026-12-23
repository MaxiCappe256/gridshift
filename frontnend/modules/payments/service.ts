import "server-only";
import { z } from "zod";
import type { Payment } from "@/generated/prisma/client";
import { getDb } from "@/lib/prisma";
import { ApiError } from "@/modules/http";
import { calculateCurrentAmount } from "./calendar";

const querySchema = z.object({ page: z.string(), limit: z.string(), term: z.string() });
export function debtQuery(url: string) {
  const params = new URL(url).searchParams;
  return querySchema.parse({
    page: params.get("page") || "1", limit: params.get("limit") || "10", term: params.get("term") ?? "",
  });
}

// Preserve the existing HTTP contract: decimal amounts are strings and the client FK is omitted.
function serializePayment({ id, month, year, amount, isPaid, paymentDate }: Payment) {
  return { id, month, year, amount: amount.toFixed(2), isPaid, paymentDate };
}

export async function debtDashboard(query: ReturnType<typeof debtQuery>, now = new Date()) {
  const page = Number(query.page);
  const limit = Number(query.limit);
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 10;
  const where = {
    isPaid: false,
    ...(query.term ? { client: { OR: [
      { name: { contains: query.term, mode: "insensitive" as const } },
      { surname: { contains: query.term, mode: "insensitive" as const } },
    ] } } : {}),
  };
  return getDb().$transaction(async tx => {
    const all = await tx.payment.findMany({ where: { isPaid: false }, select: { amount: true, clientId: true } });
    const detail = await tx.payment.findMany({
      where, include: { client: true }, orderBy: [{ year: "desc" }, { month: "desc" }],
      take: safeLimit, skip: (safePage - 1) * safeLimit,
    });
    const total = await tx.payment.count({ where });
    return {
      totalAmount: all.reduce((sum, payment) => sum + calculateCurrentAmount(payment.amount.toString(), now), 0),
      totalDebtors: new Set(all.map(payment => payment.clientId)).size,
      debtorsDetail: detail.map(payment => ({
        ...serializePayment(payment), client: payment.client,
        amountWithInterest: calculateCurrentAmount(payment.amount.toString(), now),
      })),
      totalPages: Math.max(1, Math.ceil(total / safeLimit)), currentPage: safePage,
    };
  }, { isolationLevel: "RepeatableRead" });
}

export function paymentId(value: string) {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new ApiError(400, "Invalid payment id");
  return parsed.data;
}

export function markAsPaid(id: string) {
  return getDb().$transaction(async tx => {
    // The conditional write is the atomic unpaid-to-paid transition.
    const result = await tx.payment.updateMany({
      where: { id, isPaid: false }, data: { isPaid: true, paymentDate: new Date() },
    });
    const payment = await tx.payment.findUnique({ where: { id } });
    if (!payment) throw new ApiError(404, "Payment not found");
    if (!result.count) throw new ApiError(400, "Payments is true");
    return serializePayment(payment);
  });
}
