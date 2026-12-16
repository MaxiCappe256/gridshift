import "server-only";
import { hash } from "bcrypt";
import { z } from "zod";
import { getDb } from "@/lib/prisma";

const initialAdminSchema = z.object({
  email: z.email(),
  fullName: z.string().trim().min(1),
  password: z.string().min(12).refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    { error: "password must be at most 72 UTF-8 bytes" },
  ),
});

export async function createInitialAdmin(input: unknown) {
  const { email, fullName, password } = initialAdminSchema.parse(input);
  const passwordHash = await hash(password, 12);

  return getDb().$transaction(async (db) => {
    // Serialize competing bootstrap attempts before checking the empty table.
    await db.$executeRawUnsafe('LOCK TABLE "user" IN EXCLUSIVE MODE');
    if (await db.user.count() !== 0) {
      throw new Error("Administrator bootstrap requires an empty user table");
    }
    return db.user.create({
      data: { email, fullName, password: passwordHash, roles: ["admin"] },
      select: { id: true, email: true, fullName: true },
    });
  });
}
