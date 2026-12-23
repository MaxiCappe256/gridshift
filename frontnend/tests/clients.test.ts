import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { SignJWT } from "jose";
import { GET as list, POST as create } from "@/app/api/clients/route";
import { GET as detail, PATCH as update, DELETE as remove } from "@/app/api/clients/[id]/route";
import { getDb } from "@/lib/prisma";
import { setupTestDatabase } from "./database";

let token: string;
let userToken: string;
let inactiveToken: string;
const input = { name: "Zelda", surname: "Smith", age: 29, phone: "123", planAmount: 25000 };
const context = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });
function request(method = "GET", body?: unknown, authorization = token) {
  return new Request("http://localhost/api/clients", {
    method, headers: authorization ? { Authorization: "Bearer " + authorization } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function snapshot() {
  const db = getDb();
  return [await db.client.findMany({ orderBy: { id: "asc" } }),
    await db.appointmentClient.findMany(), await db.payment.findMany()];
}

const database = setupTestDatabase(async () => {
  const secret = randomBytes(32).toString("hex");
  process.env.JWT_SECRET = secret;
  const sign = async (roles: string[], isActive = true) => {
    const user = await getDb().user.create({ data: {
      email: randomBytes(8).toString("hex") + "@example.org", password: "unused",
      fullName: "Test User", roles, isActive,
    } });
    return new SignJWT({ id: user.id }).setProtectedHeader({ alg: "HS256" })
      .setIssuedAt().setExpirationTime("1d").sign(new TextEncoder().encode(secret));
  };
  token = await sign(["admin"]);
  userToken = await sign(["user"]);
  inactiveToken = await sign(["admin"], false);
});

test("every client handler rejects unauthorized access without changing data", async () => {
  const before = await snapshot();
  for (const [authorization, status] of [["", 401], [userToken, 403], [inactiveToken, 401]] as const) {
    const responses = [await list(request("GET", undefined, authorization)),
      await detail(request("GET", undefined, authorization), context(1)),
      await create(request("POST", input, authorization)),
      await update(request("PATCH", { name: "Changed" }, authorization), context(1)),
      await remove(request("DELETE", undefined, authorization), context(1))];
    assert.deepEqual(responses.map((response) => response.status), [status, status, status, status, status]);
    assert.deepEqual(await snapshot(), before);
  }
});

test("create, detail and patch retain IDs, dates, optional values and ignore non-columns", async () => {
  const response = await create(request("POST", { ...input, paid: true, id: 777, debtCount: 9 }));
  assert.equal(response.status, 201);
  const client = await response.json();
  assert.deepEqual(client, { ...input, id: client.id, createdAt: client.createdAt });
  assert.notEqual(client.id, 777);
  assert.ok(Number.isFinite(Date.parse(client.createdAt)));
  assert.deepEqual(await (await detail(request(), context(client.id))).json(), client);
  const changed = await update(request("PATCH", { surname: "Jones", age: null, phone: null,
    paid: false, createdAt: "2000-01-01", id: 888 }), context(client.id));
  assert.equal(changed.status, 200);
  const expected = { ...client, surname: "Jones", age: null, phone: null };
  assert.deepEqual(await changed.json(), expected);
  assert.deepEqual(await (await update(request("PATCH", {}), context(client.id))).json(), expected);
  const persisted = await getDb().client.findUniqueOrThrow({ where: { id: client.id } });
  assert.deepEqual(JSON.parse(JSON.stringify(persisted)), expected);
});

test("list preserves all rows, name ordering and only unpaid debt counts", async () => {
  const ada = await (await create(request("POST", { name: "Ada", surname: "Brown", planAmount: 50000 }))).json();
  const db = getDb();
  await db.payment.createMany({ data: [
    { clientId: ada.id, month: 1, year: 2025, amount: 50000 },
    { clientId: ada.id, month: 2, year: 2025, amount: 50000 },
    { clientId: ada.id, month: 3, year: 2025, amount: 50000, isPaid: true },
  ] });
  // The legacy controller ignores queries; filtering belongs to the existing UI.
  const req = new Request("http://localhost/api/clients?search=missing&page=99&limit=1", {
    headers: { Authorization: "Bearer " + token },
  });
  const response = await list(req);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 2);
  assert.deepEqual(result.data.map((row: { name: string; debtCount: number }) =>
    [row.name, row.debtCount]), [["Ada", 2], ["Zelda", 0]]);
  assert.equal(result.data[0].age, null);
  assert.equal(result.data[0].phone, null);
  assert.ok(!("_count" in result.data[0]));
  const history = await db.payment.findMany();
  assert.equal((await update(request("PATCH", { planAmount: 60000 }), context(ada.id))).status, 200);
  assert.deepEqual(await db.payment.findMany(), history);
});

test("missing clients and invalid IDs preserve the existing public errors", async () => {
  const before = await snapshot();
  for (const handler of [detail, remove]) {
    const response = await handler(request(), context(99999));
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      statusCode: 404, error: "Not Found", message: ["El cliente no existe"],
    });
    const invalid = await handler(request(), context("bad"));
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).message, "El id debe ser un numero");
  }
  const response = await update(request("PATCH", { name: "Changed" }), context(99999));
  assert.equal(response.status, 404);
  assert.deepEqual((await response.json()).message, ["El cliente no existe"]);
  for (const id of ["bad", "1.5", "Infinity", "2147483648"]) {
    assert.equal((await update(request("PATCH", {}), context(id))).status, 400);
  }
  assert.deepEqual(await snapshot(), before);
});

test("invalid bodies are rejected before any writes", async () => {
  const before = await snapshot();
  for (const body of [{ ...input, name: "ab" }, { ...input, surname: 42 },
    { ...input, paid: "false" }, { ...input, planAmount: 1.5 },
    { ...input, planAmount: "25000" }, { ...input, phone: "1".repeat(21) },
    { ...input, age: 2.5 }, { name: "Valid", surname: "Name" }]) {
    const response = await create(request("POST", body));
    assert.equal(response.status, 400);
    assert.ok(Array.isArray((await response.json()).message));
    assert.deepEqual(await snapshot(), before);
  }
  assert.equal((await update(request("PATCH", { paid: "false" }), context(1))).status, 400);
  assert.equal((await create(new Request("http://localhost/api/clients", {
    method: "POST", body: "{", headers: { Authorization: "Bearer " + token },
  }))).status, 400);
  assert.deepEqual(await snapshot(), before);
});

test("database blocks linked deletion; API unlinks memberships and cascades payments atomically", async () => {
  const db = getDb();
  const clients = await db.client.findMany({ orderBy: { name: "asc" } });
  const [deleted, kept] = clients;
  const slot = await db.appointment.create({ data: { day: "LUNES", hour: new Date("1970-01-01T09:00:00Z") } });
  await db.appointmentClient.createMany({ data: clients.map((client) => ({ clientId: client.id, appointmentId: slot.id })) });
  const keptPayment = await db.payment.create({ data: { clientId: kept.id, month: 1, year: 2025, amount: 25000 } });
  const before = await snapshot();
  await assert.rejects(database.exec(`DELETE FROM clients WHERE id = ${deleted.id}`), { code: "23503" });
  assert.deepEqual(await snapshot(), before);
  // Inject an actual database failure after the handler unlinks memberships.
  await database.exec(`CREATE FUNCTION block_client_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'test-only deletion failure'; END $$;
    CREATE TRIGGER block_client_delete BEFORE DELETE ON clients
    FOR EACH ROW EXECUTE FUNCTION block_client_delete();`);
  const failed = await remove(request("DELETE"), context(deleted.id));
  assert.equal(failed.status, 500);
  assert.deepEqual(await failed.json(), {
    statusCode: 500, error: "Internal Server Error", message: "Error interno del servidor",
  });
  assert.deepEqual(await snapshot(), before);
  await database.exec("DROP TRIGGER block_client_delete ON clients; DROP FUNCTION block_client_delete();");
  const response = await remove(request("DELETE"), context(deleted.id));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: "Cliente eliminado correctamente" });
  assert.equal(await db.client.findUnique({ where: { id: deleted.id } }), null);
  assert.equal(await db.payment.count({ where: { clientId: deleted.id } }), 0);
  assert.deepEqual(await db.appointmentClient.findMany(), [{ appointmentId: slot.id, clientId: kept.id }]);
  assert.deepEqual(await db.payment.findMany(), [keptPayment]);
  assert.ok(await db.appointment.findUnique({ where: { id: slot.id } }));
  assert.equal((await remove(request("DELETE"), context(deleted.id))).status, 404);
});
