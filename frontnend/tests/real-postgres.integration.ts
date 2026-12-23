import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { POST as createAppointment } from "@/app/api/appointments/route";
import { POST as createClient } from "@/app/api/clients/route";
import { PATCH as pay } from "@/app/api/payments/[id]/pay/route";
import { getDb } from "@/lib/prisma";
import { createInitialAdmin } from "@/modules/auth/bootstrap";
import { login } from "@/modules/auth/session";
import { generateMonthlyDebts } from "@/modules/payments/monthly-debts";

const connection = process.env.DATABASE_URL;
if (!connection) throw new Error("Set DATABASE_URL to a disposable local PostgreSQL database");
const url = new URL(connection);
if (url.hostname !== "127.0.0.1" || url.pathname !== "/gridshift_t11") {
  throw new Error("This integration test only accepts 127.0.0.1/gridshift_t11");
}
delete process.env.DATABASE_URL_POOLED;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
after(async () => getDb().$disconnect());

test("fresh PostgreSQL serializes bootstrap, billing and settlement", async () => {
  const db = getDb();
  assert.equal(await db.user.count(), 0);
  assert.equal(await db.client.count(), 0);
  assert.equal(await db.plan.count(), 2);

  const password = "local-test-password";
  const candidates = ["first@example.org", "second@example.org"];
  const attempts = await Promise.allSettled(candidates.map((email) =>
    createInitialAdmin({ email, fullName: "Local Test Admin", password })));
  assert.deepEqual(attempts.map((result) => result.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(await db.user.count(), 1);
  const email = (await db.user.findFirstOrThrow()).email;
  const { token } = await login({ email, password });

  const created = await createClient(new Request("http://localhost/api/clients", {
    method: "POST", headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "Local", surname: "Test", planAmount: 25000 }),
  }));
  assert.equal(created.status, 201);
  const client = await created.json();
  assert.equal((await db.client.findUniqueOrThrow({ where: { id: client.id } })).name, "Local");

  const appointment = await createAppointment(new Request("http://localhost/api/appointments", {
    method: "POST", headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ day: "LUNES", hour: "08:30", clientId: client.id }),
  }));
  assert.equal(appointment.status, 201);
  assert.equal((await appointment.json()).hour, "08:30:00");
  assert.equal(await db.appointmentClient.count(), 1);

  const billingDate = new Date("2027-01-01T03:01:00Z");
  const runs = await Promise.all([generateMonthlyDebts(billingDate), generateMonthlyDebts(billingDate)]);
  assert.deepEqual(runs.map((result) => result.created).sort(), [0, 1]);
  const payment = await db.payment.findFirstOrThrow({ where: { clientId: client.id } });
  assert.equal(await db.payment.count(), 1);
  assert.equal(payment.amount.toNumber(), 25000);

  const response = await pay(new Request("http://localhost/api/payments/id/pay", {
    method: "PATCH", headers: { authorization: `Bearer ${token}` },
  }), { params: Promise.resolve({ id: payment.id }) });
  assert.equal(response.status, 200);
  const settled = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
  assert.equal(settled.isPaid, true);
  assert.ok(settled.paymentDate);
});
