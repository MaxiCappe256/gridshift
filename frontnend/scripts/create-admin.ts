import "dotenv/config";
import { createInitialAdmin } from "@/modules/auth/bootstrap";
import { getDb } from "@/lib/prisma";

let db: ReturnType<typeof getDb> | undefined;

function readHiddenPassword(): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY || !input.setRawMode) {
    throw new Error("An interactive terminal is required to enter the password");
  }
  process.stdout.write("Administrator password (hidden): ");
  input.setEncoding("utf8");
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    let password = "";
    const finish = (error?: Error) => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(password);
    };
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u0003") return finish(new Error("Cancelled"));
        if (character === "\u007f" || character === "\b") {
          password = password.slice(0, -1);
        } else if (character >= " " && password.length < 1024) {
          password += character;
        }
      }
    };
    input.on("data", onData);
  });
}

async function main() {
  if (process.argv.length > 2) {
    throw new Error("Unsupported arguments: admin:create accepts no options or values");
  }
  const email = process.env.GRIDSHIFT_ADMIN_EMAIL;
  const fullName = process.env.GRIDSHIFT_ADMIN_NAME;
  if (!email || !fullName) {
    throw new Error("Set GRIDSHIFT_ADMIN_EMAIL and GRIDSHIFT_ADMIN_NAME first");
  }
  if (!process.env.DATABASE_URL) {
    throw new Error("Set the direct DATABASE_URL for the new database first");
  }
  delete process.env.DATABASE_URL_POOLED;
  db = getDb();

  // Never print or accept the password as a command-line argument.
  const password = await readHiddenPassword();
  const admin = await createInitialAdmin({ email, fullName, password });
  process.stdout.write(`Created administrator ${admin.email} (${admin.id})\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Administrator setup failed"}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db?.$disconnect();
  });
