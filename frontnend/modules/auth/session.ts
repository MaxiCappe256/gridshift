import "server-only";
import { compare } from "bcrypt";
import { errors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { getDb } from "@/lib/prisma";
import { ApiError, handleApi } from "@/modules/http";

export const loginSchema = z.object({
  email: z.email({ error: "email must be an email" }),
  password: z.string().min(6, "password must be longer than or equal to 6 characters"),
});

function signingKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret?.trim()) throw new Error("Missing JWT_SECRET");
  return new TextEncoder().encode(secret);
}

// Keep the bcrypt work on the unknown-user path without a real account hash.
const dummyHash = "$2b$10$.0qS0qQzZyDvwbfZ5ju0vu9m7crTnYn/8ZwdIoTLTGCp14SjI1bJW";

export async function login({ email, password }: z.infer<typeof loginSchema>) {
  const user = await getDb().user.findUnique({ where: { email } });
  const valid = await compare(password, user?.password ?? dummyHash);
  if (!valid || !user?.isActive) throw new ApiError(401, "Credenciales invalidas");

  const token = await new SignJWT({ id: user.id })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime("1d")
    .sign(signingKey());

  return {
    id: user.id, email: user.email, fullName: user.fullName,
    isActive: user.isActive, roles: user.roles, token,
  };
}

async function sessionId(request: Request) {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new ApiError(401, "Unauthorized");
  const key = signingKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      requiredClaims: ["exp", "id"],
    });
    const id = z.uuid().safeParse(payload.id);
    if (id.success) return id.data;
  } catch (error) {
    if (!(error instanceof errors.JOSEError)) throw error;
  }
  throw new ApiError(401, "Token invalido");
}

export function withAdmin(request: Request, action: () => Promise<Response>) {
  return handleApi(async () => {
    const id = await sessionId(request);
    const user = await getDb().user.findUnique({
      where: { id },
      select: { isActive: true, roles: true, fullName: true },
    });
    if (!user) throw new ApiError(401, "Token invalido");
    if (!user.isActive) throw new ApiError(401, "Usuario inactivo");
    if (!user.roles.includes("admin")) {
      throw new ApiError(403, `User ${user.fullName} need a valid role: [admin]`);
    }
    return action();
  });
}
