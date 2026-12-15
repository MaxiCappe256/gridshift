import assert from "node:assert/strict";
import { test } from "node:test";
import type { AxiosRequestConfig } from "axios";

test("browser requests use same-origin API and preserve bearer authorization", async () => {
  const previousStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => key === "token" ? "test-token" : null },
  });
  try {
    const { api } = await import("@/lib/api");
    let observed: AxiosRequestConfig | undefined;
    api.defaults.adapter = async config => {
      observed = config;
      return { data: [], status: 200, statusText: "OK", headers: {}, config };
    };
    await api.get("/clients");
    assert.equal(observed?.baseURL, "/api");
    assert.equal(observed?.url, "/clients");
    assert.equal(observed?.headers?.Authorization, "Bearer test-token");
  } finally {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: previousStorage,
    });
  }
});
