import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { SignJWT } from "jose";
import { GET, POST } from "@/app/api/plans/route";
import { GET as getOne, PATCH } from "@/app/api/plans/[id]/route";
import { getDb } from "@/lib/prisma";
import { setupTestDatabase } from "./database";

let token: string;
let planId: number;
const catalog = { name: "Existing custom", code: "custom", price: 33000, description: "Keep me" };
setupTestDatabase(async () => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const db = getDb();
  const admin = await db.user.create({ data: {
    email: "admin@example.org", password: "unused", fullName: "Plans Admin", roles: ["admin"],
  } });
  token = await new SignJWT({ id: admin.id }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.JWT_SECRET));
  await db.plan.deleteMany();
  planId = (await db.plan.create({ data: catalog })).id;
  await db.plan.create({ data: { name: "Same amount", code: "same", price: 33000 } });
  const client = await db.client.create({ data: { name: "Custom", surname: "Member", planAmount: 33000 } });
  await db.client.create({ data: { name: "Other", surname: "Member", planAmount: 33000 } });
  await db.client.create({ data: { name: "Unrelated", surname: "Member", planAmount: 90000 } });
  await db.payment.create({ data: { clientId: client.id, amount: 33000, month: 1, year: 2026,
    isPaid: true, paymentDate: new Date("2026-01-03T12:00:00Z") } });
  await db.payment.create({ data: { clientId: client.id, amount: 33000, month: 2, year: 2026 } });
});

function request(method = "GET", body?: unknown, session = token) {
  return new Request("http://localhost/api/plans", { method,
    headers: session ? { authorization: `Bearer ${session}`, "Content-Type": "application/json" } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const context = (id = String(planId)) => ({ params: Promise.resolve({ id }) });
async function snapshot() {
  const db = getDb();
  return [await db.user.findMany(), await db.plan.findMany({ orderBy: { id: "asc" } }),
    await db.client.findMany({ orderBy: { id: "asc" } }), await db.payment.findMany({ orderBy: { id: "asc" } }),
    await db.appointment.findMany(), await db.appointmentClient.findMany()];
}

test("custom catalogs survive reads and counts use amounts, not plan identities", async () => {
  const before = await snapshot();
  const response = await GET(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const plans = await response.json();
  assert.equal(plans.length, 2);
  assert.deepEqual(plans.map((p: { clientCount: number }) => p.clientCount), [2, 2]);
  assert.deepEqual(plans[0], { ...catalog, id: planId, clientCount: 2, updatedAt: plans[0].updatedAt });
  assert.ok(!Number.isNaN(Date.parse(plans[0].updatedAt)));
  const single = await getOne(request(), context());
  assert.equal(single.status, 200);
  assert.deepEqual(await single.json(), { ...catalog, id: planId, updatedAt: plans[0].updatedAt });
  assert.deepEqual(await snapshot(), before);
});

test("create preserves the response contract and strips unknown properties", async () => {
  const response = await POST(request("POST", { name: "New plan", code: "new", price: 12000, id: 999 }));
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.notEqual(created.id, 999);
  assert.deepEqual({ ...created, id: 0, updatedAt: "date" }, {
    id: 0, updatedAt: "date", name: "New plan", code: "new", price: 12000, description: null,
  });
  const persisted = await getDb().plan.findUniqueOrThrow({ where: { id: created.id } });
  assert.deepEqual(JSON.parse(JSON.stringify(persisted)), created);
});

test("price propagation changes all old-amount clients atomically, never historical payments", async () => {
  const payments = await getDb().payment.findMany({ orderBy: { id: "asc" } });
  const response = await PATCH(request("PATCH", { price: 44000, code: "cannot-change" }), context());
  assert.equal(response.status, 200);
  const updated = await response.json();
  assert.equal(updated.price, 44000);
  assert.equal(updated.code, "custom");
  assert.equal(updated.updatedClientsCount, 2);
  assert.equal((await getDb().plan.findUniqueOrThrow({ where: { id: planId } })).price, 44000);
  assert.deepEqual((await getDb().client.findMany({ orderBy: { id: "asc" } })).map(c => c.planAmount),
    [44000, 44000, 90000]);
  assert.deepEqual(await getDb().payment.findMany({ orderBy: { id: "asc" } }), payments);
  const plans = await (await GET(request())).json();
  assert.deepEqual(plans.map((p: { clientCount: number }) => p.clientCount), [2, 0, 0]);
});

test("opt-out, unchanged prices and metadata-only edits never synchronize clients", async () => {
  const before = await getDb().client.findMany();
  for (const body of [{ price: 55000, updateExistingClients: false }, { price: 55000 },
    { name: "Renamed custom", description: null }]) {
    const response = await PATCH(request("PATCH", body), context());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).updatedClientsCount, 0);
    assert.deepEqual(await getDb().client.findMany(), before);
  }
});

test("a rejected client write rolls back the already-updated plan and preserves all records", async () => {
  const db = getDb();
  await db.client.updateMany({ where: { planAmount: 44000 }, data: { planAmount: 55000 } });
  await db.$executeRaw`ALTER TABLE clients ADD CONSTRAINT test_reject_plan CHECK ("planAmount" <> 66000)`;
  try {
    const before = await snapshot();
    const response = await PATCH(request("PATCH", { price: 66000 }), context());
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { statusCode: 500, error: "Internal Server Error",
      message: "Error interno del servidor" });
    assert.deepEqual(await snapshot(), before);
  } finally {
    await db.$executeRaw`ALTER TABLE clients DROP CONSTRAINT test_reject_plan`;
  }
});

test("invalid input, IDs, missing plans and duplicate names leave every table unchanged", async () => {
  const before = await snapshot();
  for (const body of [{ name: "X", code: "ok", price: 1 }, { name: "Valid", code: "x", price: 1 },
    { name: "Valid", code: "ok", price: 0 }, { name: "Valid", code: "ok", price: 1.5 },
    { name: "Valid", code: "ok", price: "10" }]) {
    const response = await POST(request("POST", body));
    assert.equal(response.status, 400);
    assert.ok(Array.isArray((await response.json()).message));
    assert.deepEqual(await snapshot(), before);
  }
  for (const body of [{ price: -1 }, { price: 1.5 }, { updateExistingClients: "false" }]) {
    assert.equal((await PATCH(request("PATCH", body), context())).status, 400);
    assert.deepEqual(await snapshot(), before);
  }
  const malformed = new Request("http://localhost/api/plans", {
    method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{",
  });
  assert.equal((await POST(malformed)).status, 400);
  for (const id of ["no", "1.5", "-1", "2147483648"]) {
    assert.equal((await getOne(request(), context(id))).status, 400);
    assert.equal((await PATCH(request("PATCH", { price: 10 }), context(id))).status, 400);
  }
  for (const handler of [getOne, PATCH]) {
    const response = await handler(request("PATCH", {}), context("999999"));
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { statusCode: 404, error: "Not Found",
      message: "El plan con ID 999999 no existe" });
  }
  assert.equal((await POST(request("POST", { name: "New plan", code: "unique", price: 1 }))).status, 500);
  assert.equal((await PATCH(request("PATCH", { name: "New plan", price: 77000 }), context())).status, 500);
  assert.deepEqual(await snapshot(), before);
});

test("all plan handlers require a current active administrator before doing any work", async () => {
  const users = getDb().user;
  const admin = await users.findFirstOrThrow();
  for (const state of ["missing", "forged", "revoked", "inactive"]) {
    await users.update({ where: { id: admin.id }, data: {
      roles: state === "revoked" ? ["user"] : ["admin"], isActive: state !== "inactive",
    } });
    const before = await snapshot();
    const session = state === "missing" ? "" : state === "forged" ? "forged" : token;
    const status = state === "revoked" ? 403 : 401;
    for (const response of [await GET(request("GET", undefined, session)),
      await POST(request("POST", catalog, session)), await getOne(request("GET", undefined, session), context()),
      await PATCH(request("PATCH", { price: 5 }, session), context())]) {
      assert.equal(response.status, status);
      assert.deepEqual(await snapshot(), before);
    }
  }
});
