import "server-only";
import { z } from "zod";
import { getDb } from "@/lib/prisma";
import { ApiError } from "@/modules/http";

const name = (label: string) => z.string({ error: (issue) => issue.input == null
  ? `El ${label} es obligatorio` : `El ${label} debe ser un texto` })
  .min(1, `El ${label} es obligatorio`)
  .min(3, `El ${label} debe tener entre 3 y 50 caracteres`)
  .max(50, `El ${label} debe tener entre 3 y 50 caracteres`);
const integer = z.number().int().min(-2147483648).max(2147483647);
export const createClientSchema = z.object({
  name: name("nombre"),
  surname: name("apellido"),
  age: integer.nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  paid: z.boolean({ error: "El pago debe ser verdadero o falso" }).nullable().optional(),
  planAmount: z.number({ error: (issue) => issue.input == null
    ? "El plan es obligatorio" : "El plan debe ser un número" })
    .int("planAmount must be an integer number").min(-2147483648).max(2147483647),
});
export const updateClientSchema = createClientSchema.partial();

export function clientId(value: string) {
  const id = Number(value);
  if (!value.trim() || !Number.isInteger(id) || id < -2147483648 || id > 2147483647) {
    throw new ApiError(400, "El id debe ser un numero");
  }
  return id;
}

function missingClient(): never {
  throw new ApiError(404, ["El cliente no existe"]);
}

export async function findClients() {
  const clients = await getDb().client.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { payments: { where: { isPaid: false } } } } },
  });
  return {
    data: clients.map(({ _count, ...client }) => ({ ...client, debtCount: _count.payments })),
    total: clients.length,
  };
}

export async function findClient(id: number) {
  return await getDb().client.findUnique({ where: { id } }) ?? missingClient();
}

// The legacy DTO accepts paid, but the entity has no such column.
function columns({ name, surname, age, phone, planAmount }: z.infer<typeof updateClientSchema>) {
  return { name, surname, age, phone, planAmount };
}

export function createClient(input: z.infer<typeof createClientSchema>) {
  return getDb().client.create({ data: { ...columns(input), name: input.name, surname: input.surname } });
}

export async function updateClient(id: number, input: z.infer<typeof updateClientSchema>) {
  await findClient(id);
  return getDb().client.update({ where: { id }, data: columns(input) });
}

export async function deleteClient(id: number) {
  await getDb().$transaction(async (tx) => {
    if (!await tx.client.findUnique({ where: { id } })) missingClient();
    // The existing membership FK is NO ACTION, while payments cascade.
    await tx.appointmentClient.deleteMany({ where: { clientId: id } });
    await tx.client.delete({ where: { id } });
  });
  return { message: "Cliente eliminado correctamente" };
}
