import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { hash } from "bcrypt";
import { jwtVerify, SignJWT } from "jose";
import { POST } from "@/app/api/auth/login/route";
import { getDb } from "@/lib/prisma";
import { withAdmin } from "@/modules/auth/session";
import { setupTestDatabase } from "./database";

const secret = randomBytes(32).toString("hex");
const credentials = { email: "admin@example.org", password: "test-only" };
const account = { email: credentials.email, fullName: "Test Admin", roles: ["admin"] };
let id: string;

setupTestDatabase(async () => {
  process.env.JWT_SECRET = secret;
  const user = await getDb().user.create({
    data: { ...account, password: await hash(credentials.password, 4) },
  });
  id = user.id;
});

const login = (body: string) => POST(new Request("http://localhost/api/auth/login", {
  method: "POST", body, headers: { "Content-Type": "application/json" },
}));

function protectedRequest(token: string, action = async () => Response.json({ ok: true })) {
  const request = new Request("http://localhost/api/clients", {
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  return withAdmin(request, action);
}

async function snapshot() {
  const db = getDb();
  return [
    await db.user.findMany(), await db.client.findMany(), await db.plan.findMany({ orderBy: { id: "asc" } }),
    await db.appointment.findMany(), await db.appointmentClient.findMany(), await db.payment.findMany(),
  ];
}

test("login preserves the user shape, excludes the hash and signs a one-day session", async () => {
  const response = await login(JSON.stringify({ ...credentials, roles: ["user"] }));
  assert.equal(response.status, 201);
  const { token, ...user } = await response.json();
  assert.deepEqual(user, { ...account, id, isActive: true });
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
    algorithms: ["HS256"], requiredClaims: ["iat", "exp"],
  });
  assert.equal(payload.id, id);
  assert.equal(payload.exp! - payload.iat!, 86400);
  assert.equal((await protectedRequest(token)).status, 200);
});

test("malformed JSON, invalid email and short passwords return validation errors", async () => {
  for (const body of ["{", JSON.stringify({ ...credentials, email: "bad" }),
    JSON.stringify({ ...credentials, password: "short" })]) {
    const response = await login(body);
    assert.equal(response.status, 400);
    assert.ok(Array.isArray((await response.json()).message));
  }
});

test("unknown user and wrong password return the same error without a token", async () => {
  const before = await snapshot();
  for (const change of [{ email: "missing@example.org" }, { password: "incorrect" }]) {
    const response = await login(JSON.stringify({ ...credentials, ...change }));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      statusCode: 401, message: "Credenciales invalidas", error: "Unauthorized",
    });
    assert.deepEqual(await snapshot(), before);
  }
});

test("missing, forged, expired and incomplete tokens never authorize requests", async () => {
  const key = new TextEncoder().encode(secret);
  const sign = (claims: Record<string, unknown>, signingKey = key) =>
    new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).sign(signingKey);
  const future = Math.floor(Date.now() / 1000) + 3600;
  for (const token of ["", "malformed", await sign({ id, exp: 1 }), await sign({ id }),
    await sign({ id: "bad", exp: future }), await sign({ id, exp: future }, randomBytes(32))]) {
    assert.equal((await protectedRequest(token)).status, 401);
  }
});

test("missing signing configuration fails closed without exposing secrets", async () => {
  delete process.env.JWT_SECRET;
  try {
    const response = await login(JSON.stringify(credentials));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      statusCode: 500, error: "Internal Server Error", message: "Error interno del servidor",
    });
  } finally {
    process.env.JWT_SECRET = secret;
  }
});

test("a valid legacy token cannot outlive admin privileges or account deletion", async () => {
  const token = await new SignJWT({ id }).setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt().setExpirationTime("1d").sign(new TextEncoder().encode(secret));
  const users = getDb().user;
  let calls = 0;
  const write = async () => {
    calls++;
    await getDb().client.create({ data: { name: "Test", surname: "Write" } });
    return Response.json({ ok: true });
  };
  await users.update({ where: { id }, data: { roles: ["user"] } });
  const revoked = await snapshot();
  assert.equal((await protectedRequest(token, write)).status, 403);
  assert.deepEqual(await snapshot(), revoked);
  await users.update({ where: { id }, data: { roles: ["admin"], isActive: false } });
  const inactive = await snapshot();
  assert.equal((await protectedRequest(token, write)).status, 401);
  assert.equal((await login(JSON.stringify(credentials))).status, 401);
  assert.deepEqual(await snapshot(), inactive);
  await users.delete({ where: { id } });
  assert.equal((await protectedRequest(token, write)).status, 401);
  assert.equal(calls, 0);
});
