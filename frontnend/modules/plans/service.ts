import "server-only";
import { z } from "zod";
import { getDb } from "@/lib/prisma";
import { ApiError } from "@/modules/http";

const name = z.string({ error: "El nombre debe ser un texto" })
  .min(2, "El nombre debe tener entre 2 y 60 caracteres")
  .max(60, "El nombre debe tener entre 2 y 60 caracteres");
const price = z.number({ error: "El precio debe ser un número entero" })
  .int("El precio debe ser un número entero").positive("El precio debe ser mayor a 0")
  .max(2147483647, "El precio debe ser un número entero válido");
const description = z.string().nullable().optional();

export const createPlanSchema = z.object({
  name,
  code: z.string({ error: "El código debe ser un texto" })
    .min(2, "El código debe tener entre 2 y 40 caracteres")
    .max(40, "El código debe tener entre 2 y 40 caracteres"),
  price,
  description,
});

export const updatePlanSchema = z.object({
  name: name.optional(), price: price.optional(), description,
  updateExistingClients: z.boolean({ error: "updateExistingClients debe ser un booleano" })
    .nullable().optional(),
});

export function planId(value: string) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    throw new ApiError(400, "El id debe ser un numero");
  }
  return id;
}

export async function listPlans() {
  const db = getDb();
  const countsByPrice = db.client.groupBy({
    by: ["planAmount"],
    _count: { _all: true },
  });
  const [plans, counts] = await db.$transaction([
    db.plan.findMany({ orderBy: { id: "asc" } }),
    countsByPrice,
  ]);
  const byAmount = new Map(counts.map(c => [c.planAmount, c._count._all]));
  return plans.map(plan => ({ ...plan, clientCount: byAmount.get(plan.price) ?? 0 }));
}

export async function findPlan(id: number) {
  const plan = await getDb().plan.findUnique({ where: { id } });
  if (!plan) throw new ApiError(404, `El plan con ID ${id} no existe`);
  return plan;
}

export function createPlan(data: z.infer<typeof createPlanSchema>) {
  return getDb().plan.create({ data });
}

export function updatePlan(id: number, input: z.infer<typeof updatePlanSchema>) {
  return getDb().$transaction(async tx => {
    // Serialize same-plan updates before reading the amount being replaced.
    await tx.$queryRaw`SELECT id FROM plans WHERE id = ${id} FOR UPDATE`;
    const existing = await tx.plan.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, `El plan con ID ${id} no existe`);
    const { updateExistingClients = true, ...data } = input;
    const plan = await tx.plan.update({ where: { id }, data });
    let updatedClientsCount = 0;
    if (data.price !== undefined && data.price !== existing.price && updateExistingClients) {
      const result = await tx.client.updateMany({
        where: { planAmount: existing.price }, data: { planAmount: data.price },
      });
      updatedClientsCount = result.count;
    }
    return { ...plan, updatedClientsCount };
  });
}
