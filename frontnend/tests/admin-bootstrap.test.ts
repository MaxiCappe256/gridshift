import assert from "node:assert/strict";
import { test } from "node:test";
import { compare } from "bcrypt";
import { createInitialAdmin } from "@/modules/auth/bootstrap";
import { getDb } from "@/lib/prisma";
import { setupTestDatabase } from "./database";

setupTestDatabase(async () => {});

const input = {
  email: "owner@example.org",
  fullName: "Test Owner",
  password: "é".repeat(36), // 72 UTF-8 bytes.
};

test("bootstrap rejects invalid credentials without writing a user", async () => {
  for (const change of [{ email: "not-an-email" }, { password: "short" },
    { password: "a".repeat(73) }, { password: "é".repeat(37) }]) {
    await assert.rejects(createInitialAdmin({ ...input, ...change }));
    assert.equal(await getDb().user.count(), 0);
  }
});

test("bootstrap creates one administrator with a bcrypt password in an empty database", async () => {
  const result = await createInitialAdmin(input);
  const users = await getDb().user.findMany();
  assert.equal(users.length, 1);
  assert.deepEqual(result, { id: users[0].id, email: input.email, fullName: input.fullName });
  assert.equal(users[0].isActive, true);
  assert.deepEqual(users[0].roles, ["admin"]);
  assert.notEqual(users[0].password, input.password);
  assert.equal(await compare(input.password, users[0].password), true);
});

test("bootstrap rejects a second account without changing existing data", async () => {
  await getDb().user.create({
    data: { email: "existing@example.org", fullName: "Existing User", password: "test-hash" },
  });
  const before = await getDb().user.findMany();
  await assert.rejects(createInitialAdmin({ ...input, email: "other@example.org" }),
    /empty user table/);
  assert.deepEqual(await getDb().user.findMany(), before);
});
