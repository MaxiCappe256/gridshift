import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("admin CLI rejects unsupported arguments before prompting or connecting", () => {
  const result = spawnSync(process.execPath, [
    "--conditions=react-server", "--import", "tsx", "scripts/create-admin.ts", "--dry-run",
  ], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
    env: {
      ...process.env,
      DATABASE_URL: "postgresql://postgres@127.0.0.1:1/unused",
      GRIDSHIFT_ADMIN_EMAIL: "owner@example.org",
      GRIDSHIFT_ADMIN_NAME: "Test Owner",
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unsupported arguments/);
  assert.doesNotMatch(result.stdout, /Administrator password|Created administrator/);
});
