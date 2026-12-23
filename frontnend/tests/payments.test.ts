import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mock, test } from "node:test";
import { SignJWT } from "jose";
import { GET } from "@/app/api/payments/dashboard/debts/route";
import { PATCH } from "@/app/api/payments/[id]/pay/route";
import { businessDate, calculateCurrentAmount } from "@/modules/payments/calendar";
import { getDb } from "@/lib/prisma";
import { setupTestDatabase } from "./database";

let token: string;
let userToken: string;
let inactiveToken: string;
let ids: string[];
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (path = "", authorization = token, method = "GET") =>
  new Request("http://localhost/api/payments/" + path, {
    method, headers: authorization ? { Authorization: "Bearer " + authorization } : {},
  });
const dashboard = (query = "") => GET(request("dashboard/debts" + query));
const pay = (id: string, authorization = token) => PATCH(request(id + "/pay", authorization, "PATCH"), context(id));
const snapshot = () => getDb().payment.findMany({ orderBy: { id: "asc" } });

setupTestDatabase(async () => {
  const secret = randomBytes(32).toString("hex");
  process.env.JWT_SECRET = secret;
  delete process.env.BUSINESS_TIME_ZONE;
  const sign = async (roles: string[], isActive = true) => {
    const user = await getDb().user.create({ data: {
      email: randomUUID() + "@example.org", password: "unused", fullName: "Test User", roles, isActive,
    } });
    return new SignJWT({ id: user.id }).setProtectedHeader({ alg: "HS256" })
      .setIssuedAt().setExpirationTime(4102444800).sign(new TextEncoder().encode(secret));
  };
  token = await sign(["admin"]);
  userToken = await sign(["user"]);
  inactiveToken = await sign(["admin"], false);
  const db = getDb();
  const clients = [];
  for (const [name, surname] of [["Ana", "Brown"], ["Ben", "ANA"], ["Chris", "Smith"]]) {
    clients.push(await db.client.create({ data: { name, surname } }));
  }
  ids = [];
  for (const [index, client] of clients.entries()) {
    const payment = await db.payment.create({ data: {
      clientId: client.id, month: 3 - index, year: 2025, amount: index === 2 ? "300.25" : "100.50",
    } });
    ids.push(payment.id);
  }
  await db.payment.create({ data: { clientId: clients[0].id, month: 1, year: 2024,
    amount: "999.99", isPaid: true, paymentDate: new Date("2024-01-10T12:00:00Z") } });
});

test("dashboard and settlement require active administrator access without writes", async () => {
  const before = await snapshot();
  for (const [authorization, status] of [["", 401], [userToken, 403], [inactiveToken, 401]] as const) {
    assert.equal((await GET(request("dashboard/debts", authorization))).status, status);
    assert.equal((await pay(ids[0], authorization)).status, status);
    assert.deepEqual(await snapshot(), before);
  }
});

test("filtered pagination counts two matches, excludes the third, and retains global totals", async () => {
  const before = await snapshot();
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-15T15:00:00Z") });
  try {
    for (const [page, id, name] of [[1, ids[0], "Ana"], [2, ids[1], "Ben"]] as const) {
      const response = await dashboard(`?term=ana&page=${page}&limit=1`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const body = await response.json();
      assert.deepEqual({ ...body, debtorsDetail: undefined }, {
        totalAmount: 501.25, totalDebtors: 3, totalPages: 2, currentPage: page, debtorsDetail: undefined,
      });
      assert.equal(body.debtorsDetail.length, 1);
      assert.equal(body.debtorsDetail[0].id, id);
      assert.equal(body.debtorsDetail[0].client.name, name);
      assert.equal(body.debtorsDetail[0].amount, "100.50");
      assert.equal(body.debtorsDetail[0].amountWithInterest, 100.5);
      assert.equal(body.debtorsDetail[0].paymentDate, null);
      assert.ok(!("clientId" in body.debtorsDetail[0]));
    }
    const empty = await (await dashboard("?term=missing&page=2&limit=1")).json();
    assert.deepEqual(empty, { totalAmount: 501.25, totalDebtors: 3, totalPages: 1, currentPage: 2, debtorsDetail: [] });
    const normalized = await (await dashboard("?page=NaN&limit=-1")).json();
    assert.equal(normalized.currentPage, 1);
    assert.equal(normalized.debtorsDetail.length, 3);
    assert.deepEqual(normalized.debtorsDetail.map((p: { id: string }) => p.id), ids);
    assert.equal((await (await dashboard("?page=1&limit=999")).json()).totalPages, 1);
    const wildcard = await (await dashboard("?term=%25")).json();
    assert.equal(wildcard.debtorsDetail.length, 3);
    assert.deepEqual(await snapshot(), before);
  } finally { mock.timers.reset(); }
});

test("interest boundaries use business dates and preserve legacy per-payment rounding", async () => {
  for (const [day, expected, total] of [[15, 100.5, 501.25], [16, 111, 552], [21, 111, 552], [22, 116, 577]]) {
    mock.timers.enable({ apis: ["Date"], now: new Date(`2026-12-${day}T15:00:00Z`) });
    try {
      const body = await (await dashboard()).json();
      assert.equal(body.debtorsDetail[0].amountWithInterest, expected);
      assert.equal(body.totalAmount, total);
    } finally { mock.timers.reset(); }
  }
  const midnight = new Date("2027-01-01T01:00:00Z");
  assert.deepEqual(businessDate(midnight), { year: 2026, month: 12, day: 31 });
  assert.deepEqual(businessDate(midnight, "UTC"), { year: 2027, month: 1, day: 1 });
  assert.equal(calculateCurrentAmount("100.50", new Date("2026-12-16T02:59:59Z")), 100.5);
  assert.equal(calculateCurrentAmount("100.50", new Date("2026-12-16T03:00:00Z")), 111);
  process.env.BUSINESS_TIME_ZONE = "UTC";
  try { assert.deepEqual(businessDate(midnight), { year: 2027, month: 1, day: 1 }); }
  finally { delete process.env.BUSINESS_TIME_ZONE; }
  const before = await snapshot();
  process.env.BUSINESS_TIME_ZONE = "Invalid/Zone";
  try { assert.equal((await dashboard()).status, 500); }
  finally { delete process.env.BUSINESS_TIME_ZONE; }
  assert.deepEqual(await snapshot(), before);
});

test("invalid and missing payment IDs leave all stored payments untouched", async () => {
  const before = await snapshot();
  assert.equal((await pay("bad")).status, 400);
  const missing = await pay(randomUUID());
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).message, "Payment not found");
  assert.deepEqual(await snapshot(), before);
});

test("settlement persists the exact payment ID, status and date without rewriting amounts", async () => {
  const before = await snapshot();
  const start = Date.now();
  const response = await pay(ids[0]);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ["amount", "id", "isPaid", "month", "paymentDate", "year"]);
  const persisted = await getDb().payment.findUniqueOrThrow({ where: { id: ids[0] } });
  assert.equal(body.id, ids[0]);
  assert.equal(body.isPaid, true);
  assert.equal(body.amount, "100.50");
  assert.equal(body.paymentDate, persisted.paymentDate!.toISOString());
  assert.equal(persisted.isPaid, true);
  assert.ok(persisted.paymentDate!.getTime() >= start && persisted.paymentDate!.getTime() <= Date.now());
  assert.equal(persisted.amount.toFixed(2), "100.50");
  assert.deepEqual((await snapshot()).filter(p => p.id !== ids[0]), before.filter(p => p.id !== ids[0]));
  const after = await snapshot();
  const duplicate = await pay(ids[0]);
  assert.equal(duplicate.status, 400);
  assert.equal((await duplicate.json()).message, "Payments is true");
  assert.deepEqual(await snapshot(), after);
});

test("concurrent settlements succeed once and preserve the winning timestamp", async () => {
  const results = await Promise.all([pay(ids[1]), pay(ids[1])]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
  const winner = await results.find(r => r.status === 200)!.json();
  const stored = await getDb().payment.findUniqueOrThrow({ where: { id: ids[1] } });
  assert.equal(winner.id, stored.id);
  assert.equal(winner.isPaid, stored.isPaid);
  assert.equal(winner.paymentDate, stored.paymentDate!.toISOString());
});

test("unlinked unpaid payments remain visible and contribute one debtor to global totals", async () => {
  const orphan = await getDb().payment.create({ data: { month: 1, year: 2020, amount: "1.01" } });
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-15T15:00:00Z") });
  try {
    const body = await (await dashboard()).json();
    assert.equal(body.totalAmount, 301.26);
    assert.equal(body.totalDebtors, 2);
    const detail = body.debtorsDetail.find((payment: { id: string }) => payment.id === orphan.id);
    assert.equal(detail.client, null);
    assert.equal(detail.amount, "1.01");
  } finally { mock.timers.reset(); }
});
