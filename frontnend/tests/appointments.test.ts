import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { SignJWT } from "jose";
import { GET, POST } from "@/app/api/appointments/route";
import { GET as detail, PATCH, DELETE } from "@/app/api/appointments/[id]/route";
import { getDb } from "@/lib/prisma";
import { setupTestDatabase } from "./database";

let token: string;
let adminId: string;
let clients: number[];
let groupId: number;
const days = ["LUNES", "MARTES", "MIERCOLES", "JUEVES", "VIERNES", "SABADO", "DOMINGO"];
const database = setupTestDatabase(async () => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const db = getDb();
  adminId = (await db.user.create({ data: { email: "admin@example.org", password: "unused",
    fullName: "Schedule Admin", roles: ["admin"] } })).id;
  token = await new SignJWT({ id: adminId }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.JWT_SECRET));
  clients = [];
  for (const name of ["First", "Second", "Third"]) {
    clients.push((await db.client.create({ data: { name, surname: "Member" } })).id);
  }
  await db.payment.create({ data: { clientId: clients[0], amount: 30000, month: 1, year: 2026 } });
});

function request(method = "GET", body?: unknown, session = token) {
  return new Request("http://localhost/api/appointments", { method,
    headers: session ? { authorization: `Bearer ${session}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const context = (id = groupId) => ({ params: Promise.resolve({ id: String(id) }) });
async function snapshot() {
  const tables = ['"user"', "clients", "plans", "payments", "appointment", "appointment_clients_clients"];
  return Promise.all(tables.map(table => database.query(`SELECT * FROM ${table} ORDER BY 1,2`)));
}
async function rejected(response: Response, status: number, message: string | string[], before: unknown) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { statusCode: status,
    error: status === 400 ? "Bad Request" : "Not Found", message });
  assert.deepEqual(await snapshot(), before);
}

test("create and join preserve one weekly group, clients and serialized seconds", async () => {
  const clientRows = await getDb().client.findMany({ orderBy: { id: "asc" } });
  const payments = await getDb().payment.findMany();
  const first = await POST(request("POST", { day: "LUNES", hour: "08:30", clientId: clients[0], id: 999 }));
  assert.equal(first.status, 201);
  assert.equal(first.headers.get("cache-control"), "no-store");
  const group = await first.json();
  groupId = group.id;
  assert.notEqual(groupId, 999);
  assert.deepEqual(group, { id: groupId, day: "LUNES", hour: "08:30:00",
    clients: JSON.parse(JSON.stringify([clientRows[0]])) });
  const joined = await POST(request("POST", { day: "LUNES", hour: "08:30:00", clientId: clients[1] }));
  assert.equal(joined.status, 201);
  assert.deepEqual(await joined.json(), { ...group, clients: JSON.parse(JSON.stringify(clientRows.slice(0, 2))) });
  assert.equal(await getDb().appointment.count(), 1);
  assert.equal(await getDb().appointmentClient.count(), 2);
  assert.deepEqual(await getDb().client.findMany({ orderBy: { id: "asc" } }), clientRows);
  assert.deepEqual(await getDb().payment.findMany(), payments);
});

test("duplicate memberships and missing clients preserve distinct legacy error shapes", async () => {
  const before = await snapshot();
  await rejected(await POST(request("POST", { day: "LUNES", hour: "08:30", clientId: clients[0] })),
    400, ["El cliente ya esta anotado en ese turno"], before);
  await rejected(await POST(request("POST", { day: "LUNES", hour: "08:30", clientId: 99999 })),
    404, ["El cliente no existe"], before);
  await rejected(await PATCH(request("PATCH", { addClientId: clients[0] }), context()),
    400, "El cliente ya está en este turno", before);
  await rejected(await PATCH(request("PATCH", { addClientId: 99999 }), context()),
    404, "El cliente no existe", before);
});

test("all weekdays and second-precision times survive list and detail reads", async () => {
  for (const day of days) {
    const response = await POST(request("POST", { day, hour: "23:59:45", clientId: clients[0] }));
    assert.equal(response.status, 201);
    const group = await response.json();
    assert.equal(group.day, day);
    assert.equal(group.hour, "23:59:45");
    assert.deepEqual(await (await detail(request(), context(group.id))).json(), group);
  }
  const before = await snapshot();
  const response = await GET(request());
  assert.equal(response.status, 200);
  const list = await response.json();
  assert.equal(list.total, 8);
  assert.equal(list.data.length, 8);
  assert.ok(list.data.every((group: { hour: string }) => /^\d{2}:\d{2}:\d{2}$/.test(group.hour)));
  assert.deepEqual(await snapshot(), before);
});

test("moves, additions and removals are atomic, including add-then-remove ordering", async () => {
  const before = await snapshot();
  await rejected(await PATCH(request("PATCH", { day: "LUNES", hour: "23:59:45", removeClientId: clients[0] }), context()),
    400, "Ya existe un turno con ese día y hora", before);
  await rejected(await PATCH(request("PATCH", { day: "MARTES", hour: "07:00", addClientId: 99999 }), context()),
    404, "El cliente no existe", before);
  let response = await PATCH(request("PATCH", { day: "MARTES", hour: "07:00", addClientId: String(clients[2]),
    removeClientId: clients[1], clients: [] }), context());
  assert.equal(response.status, 200);
  let group = await response.json();
  assert.deepEqual({ day: group.day, hour: group.hour, ids: group.clients.map((c: { id: number }) => c.id) },
    { day: "MARTES", hour: "07:00:00", ids: [clients[0], clients[2]] });
  response = await PATCH(request("PATCH", { removeClientId: clients[2] }), context());
  assert.equal(response.status, 200);
  response = await PATCH(request("PATCH", { addClientId: clients[2], removeClientId: clients[2] }), context());
  assert.equal(response.status, 200);
  group = await response.json();
  assert.deepEqual(group.clients.map((c: { id: number }) => c.id), [clients[0]]);
  const fresh = await detail(request(), context());
  assert.deepEqual(await fresh.json(), group);
  const unchanged = await snapshot();
  response = await PATCH(request("PATCH", { day: null, hour: null, addClientId: null,
    removeClientId: 99999 }), context());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), group);
  assert.deepEqual(await snapshot(), unchanged);
  response = await PATCH(request("PATCH", { removeClientId: clients[0] }), context());
  assert.deepEqual((await response.json()).clients, []);
  assert.ok(await getDb().appointment.findUnique({ where: { id: groupId } }));
});

test("invalid inputs and missing IDs are rejected without writes", async () => {
  const before = await snapshot();
  for (const body of [{ day: "INVALID", hour: "08:00", clientId: clients[0] },
    { day: "LUNES", hour: "25:00", clientId: clients[0] },
    { day: "LUNES", hour: "08:00", clientId: "1" }]) {
    const response = await POST(request("POST", body));
    assert.equal(response.status, 400);
    assert.ok(Array.isArray((await response.json()).message));
    assert.deepEqual(await snapshot(), before);
  }
  for (const body of [{ day: "INVALID" }, { hour: "08:60" }, { addClientId: "NaN" }]) {
    assert.equal((await PATCH(request("PATCH", body), context())).status, 400);
    assert.deepEqual(await snapshot(), before);
  }
  for (const field of ["addClientId", "removeClientId"]) {
    for (const value of [0, "0", "", "  "]) {
      const response = await PATCH(request("PATCH", { hour: "23:41", [field]: value }), context());
      assert.equal(response.status, 400);
      assert.deepEqual(await snapshot(), before);
    }
  }
  for (const handler of [detail, PATCH, DELETE]) {
    assert.equal((await handler(request("PATCH", {}), { params: Promise.resolve({ id: "bad" }) })).status, 400);
    await rejected(await handler(request("PATCH", {}), context(99999)), 404,
      handler === DELETE ? ["El turno no existe"] : "El turno no existe", before);
  }
});

test("delete removes only its group and joins, leaving clients and payments untouched", async () => {
  const db = getDb();
  const clientsBefore = await db.client.findMany();
  const paymentsBefore = await db.payment.findMany();
  const count = await db.appointment.count();
  const response = await DELETE(request("DELETE"), context());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "Turno eliminado correctamente");
  assert.equal(await db.appointment.count(), count - 1);
  assert.equal(await db.appointmentClient.count({ where: { appointmentId: groupId } }), 0);
  assert.deepEqual(await db.client.findMany(), clientsBefore);
  assert.deepEqual(await db.payment.findMany(), paymentsBefore);
});

test("each handler denies missing, forged, inactive and non-admin sessions without changes", async () => {
  for (const state of ["missing", "forged", "inactive", "revoked"]) {
    await getDb().user.update({ where: { id: adminId }, data: {
      isActive: state !== "inactive", roles: state === "revoked" ? ["user"] : ["admin"],
    } });
    const before = await snapshot();
    const session = state === "missing" ? "" : state === "forged" ? "forged" : token;
    for (const response of [await GET(request("GET", undefined, session)),
      await POST(request("POST", { day: "LUNES", hour: "09:00", clientId: clients[0] }, session)),
      await detail(request("GET", undefined, session), context()),
      await PATCH(request("PATCH", { hour: "09:00" }, session), context()),
      await DELETE(request("DELETE", undefined, session), context())]) {
      assert.equal(response.status, state === "revoked" ? 403 : 401);
      assert.deepEqual(await snapshot(), before);
    }
  }
});
