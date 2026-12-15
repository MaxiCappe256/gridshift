import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { WeekDay } from "@/generated/prisma/enums";
import { getDb } from "@/lib/prisma";
import { ApiError } from "@/modules/http";

const day = z.enum(WeekDay, { error: "Dia invalido" });
const hour = z.string({ error: "La hora debe ser texto en formato HH:MM (Horas:Minutos)" })
  .min(1, "La hora es obligatoria")
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, "La hora debe tener formato HH:MM o HH:MM:SS");
const integer = z.number({ error: "El clienteId debe ser un numero" })
  .int().min(-2147483648).max(2147483647);
const memberId = z.preprocess(
  value => typeof value === "string" && value.trim() ? Number(value) : value,
  integer.positive().nullable().optional(),
);
export const createAppointmentSchema = z.object({ day, hour, clientId: integer });
export const updateAppointmentSchema = z.object({
  day: day.nullable().optional(), hour: hour.nullable().optional(),
  addClientId: memberId, removeClientId: memberId,
});

export function appointmentId(value: string) {
  const id = Number(value);
  if (!value.trim() || !Number.isInteger(id) || id < -2147483648 || id > 2147483647) {
    throw new ApiError(400, "El id debe ser un numero");
  }
  return id;
}

const include = { memberships: { include: { client: true }, orderBy: { clientId: "asc" } } } as const;
type Group = Prisma.AppointmentGetPayload<{ include: typeof include }>;
const time = (value: string) => new Date(`1970-01-01T${value.length === 5 ? value + ":00" : value}Z`);
function serialize({ memberships, hour, ...appointment }: Group) {
  return { ...appointment, hour: hour.toISOString().slice(11, 19),
    clients: memberships.map(membership => membership.client) };
}

async function findGroup(tx: Prisma.TransactionClient, id: number) {
  const group = await tx.appointment.findUnique({ where: { id }, include });
  if (!group) throw new ApiError(404, "El turno no existe");
  return group;
}

function mutate<T>(action: (tx: Prisma.TransactionClient) => Promise<T>) {
  return getDb().$transaction(async tx => {
    // Slots can be absent: a row lock alone cannot serialize concurrent creation.
    // Serialize short schedule writes, leaving ordinary reads concurrent.
    await tx.$executeRaw`LOCK TABLE appointment IN SHARE ROW EXCLUSIVE MODE`;
    return action(tx);
  });
}

export async function listAppointments() {
  const data = (await getDb().appointment.findMany({ include, orderBy: { id: "asc" } })).map(serialize);
  return { data, total: data.length };
}

export async function findAppointment(id: number) {
  return serialize(await findGroup(getDb(), id));
}

export function createAppointment(input: z.infer<typeof createAppointmentSchema>) {
  return mutate(async tx => {
    const { day, clientId } = input;
    if (!await tx.client.findUnique({ where: { id: clientId } })) {
      throw new ApiError(404, ["El cliente no existe"]);
    }
    const hour = time(input.hour);
    let group = await tx.appointment.findUnique({ where: { day_hour: { day, hour } }, include });
    if (group) {
      if (group.memberships.some(membership => membership.clientId === clientId)) {
        throw new ApiError(400, ["El cliente ya esta anotado en ese turno"]);
      }
      await tx.appointmentClient.create({ data: { appointmentId: group.id, clientId } });
      group = await findGroup(tx, group.id);
    } else {
      group = await tx.appointment.create({ data: { day, hour,
        memberships: { create: { clientId } } }, include });
    }
    return serialize(group);
  });
}

export function updateAppointment(id: number, input: z.infer<typeof updateAppointmentSchema>) {
  return mutate(async tx => {
    const group = await findGroup(tx, id);
    const day = input.day ?? group.day;
    const hour = input.hour ? time(input.hour) : group.hour;
    if (input.day || input.hour) {
      const occupied = await tx.appointment.findUnique({ where: { day_hour: { day, hour } } });
      if (occupied && occupied.id !== id) {
        throw new ApiError(400, "Ya existe un turno con ese día y hora");
      }
      await tx.appointment.update({ where: { id }, data: { day, hour } });
    }
    if (input.addClientId) {
      const clientId = input.addClientId;
      if (!await tx.client.findUnique({ where: { id: clientId } })) {
        throw new ApiError(404, "El cliente no existe");
      }
      if (group.memberships.some(membership => membership.clientId === clientId)) {
        throw new ApiError(400, "El cliente ya está en este turno");
      }
      await tx.appointmentClient.create({ data: { appointmentId: id, clientId } });
    }
    if (input.removeClientId) {
      await tx.appointmentClient.deleteMany({ where: { appointmentId: id, clientId: input.removeClientId } });
    }
    return serialize(await findGroup(tx, id));
  });
}

export function deleteAppointment(id: number) {
  return mutate(async tx => {
    if (!await tx.appointment.findUnique({ where: { id } })) {
      throw new ApiError(404, ["El turno no existe"]);
    }
    await tx.appointment.delete({ where: { id } });
    return "Turno eliminado correctamente";
  });
}
