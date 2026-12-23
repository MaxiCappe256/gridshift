import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { GET } from "@/app/api/cron/monthly-debts/route";
import { getDb } from "@/lib/prisma";
import { businessDate } from "@/modules/payments/calendar";
import { generateMonthlyDebts } from "@/modules/payments/monthly-debts";
import { setupTestDatabase } from "./database";

const secret = randomUUID();
setupTestDatabase(async () => {
  process.env.CRON_SECRET = secret;
  await getDb().client.createMany({ data: [
    { name: "Ana", surname: "Test", planAmount: 25000 },
    { name: "Ben", surname: "Test", planAmount: 50000 },
  ] });
});
const request = (token: string = secret) => new Request("http://localhost/api/cron/monthly-debts", {
  headers: token ? { authorization: `Bearer ${token}` } : {},
});

test("denies unauthenticated invocation without writes", async () => {
  for (const token of ["", "wrong"]) assert.equal((await GET(request(token))).status, 401);
  assert.equal(await getDb().payment.count(), 0);
});

test("generates one period per client and repeated runs preserve amounts", async () => {
  const now = new Date("2026-02-01T03:01:00Z");
  const { month, year } = businessDate(now);
  assert.equal((await generateMonthlyDebts(now)).created, 2);
  const first = await getDb().payment.findMany({ orderBy: { clientId: "asc" } });
  assert.deepEqual(first.map(p => [p.month, p.year, p.amount.toNumber()]),
    [[month, year, 25000], [month, year, 50000]]);
  assert.equal((await generateMonthlyDebts(now)).created, 0);
  assert.deepEqual(await getDb().payment.findMany({ orderBy: { clientId: "asc" } }), first);
});

test("detects existing duplicate charges and leaves the database unchanged", async () => {
  const now = new Date("2026-02-01T03:01:00Z");
  const { month, year } = businessDate(now);
  const clientId = (await getDb().client.findFirst())!.id;
  await getDb().payment.create({ data: { clientId, month, year, amount: 25000 } });
  const before = await getDb().payment.findMany({ orderBy: { id: "asc" } });
  await assert.rejects(generateMonthlyDebts(now), { status: 409 });
  assert.deepEqual(await getDb().payment.findMany({ orderBy: { id: "asc" } }), before);
});

test("does not bill clients created after the monthly billing date", async () => {
  const before = await getDb().payment.findMany({ orderBy: { id: "asc" } });
  const result = await generateMonthlyDebts(new Date("2026-03-16T03:00:00Z"));
  assert.equal(result.created, 0);
  assert.deepEqual(await getDb().payment.findMany({ orderBy: { id: "asc" } }), before);
});
