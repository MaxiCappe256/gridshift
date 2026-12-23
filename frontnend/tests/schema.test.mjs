import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migrations = new URL("../prisma/migrations/", import.meta.url);

test("migrations preserve legacy PostgreSQL shapes and relationships", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const folders = await readdir(migrations, { withFileTypes: true });
  for (const name of folders.filter((f) => f.isDirectory()).map((f) => f.name).sort()) {
    await db.exec(await readFile(new URL(name + "/migration.sql", migrations), "utf8"));
  }
  const plans = await db.query("SELECT code, price FROM plans ORDER BY id");
  assert.deepEqual(plans.rows, [
    { code: "basico", price: 25000 },
    { code: "pro", price: 50000 },
  ]);
  await db.exec(`
    INSERT INTO "user" (email, password, "fullName") VALUES ('a@example.org', 'fixture', 'Admin');
    INSERT INTO clients (name, surname) VALUES ('Ana', 'Test'), ('Ben', 'Test');
    INSERT INTO appointment (day, hour) VALUES ('DOMINGO', '07:00');
    INSERT INTO appointment_clients_clients ("appointmentId","clientsId") VALUES (1,1), (1,2);
    INSERT INTO payments (month, year, amount, "clientId") VALUES (1, 2026, 100.50, 1);
  `);
  const { rows } = await db.query(`
    SELECT a.hour::text, array_agg(j."clientsId" ORDER BY j."clientsId") AS members
    FROM appointment a JOIN appointment_clients_clients j ON j."appointmentId" = a.id
    GROUP BY a.hour
  `);
  assert.deepEqual(rows, [{ hour: "07:00:00", members: [1, 2] }]);
  const account = await db.query('SELECT "isActive", roles FROM "user"');
  assert.deepEqual(account.rows, [{ isActive: true, roles: ["user"] }]);
  const payments = await db.query('SELECT amount::text, "isPaid", "paymentDate" FROM payments');
  assert.deepEqual(payments.rows, [{ amount: "100.50", isPaid: false, paymentDate: null }]);
  await assert.rejects(db.exec("INSERT INTO appointment (day, hour) VALUES ('DOMINGO', '07:00')"), { code: "23505" });
  await assert.rejects(db.exec("INSERT INTO appointment_clients_clients VALUES (1,1)"), { code: "23505" });
  await db.exec("DELETE FROM appointment WHERE id = 1; DELETE FROM clients WHERE id = 1;");
  assert.equal((await db.query("SELECT * FROM appointment_clients_clients")).rows.length, 0);
  assert.equal((await db.query("SELECT * FROM payments")).rows.length, 0);
  assert.equal((await db.query("SELECT * FROM clients")).rows.length, 1);
});
