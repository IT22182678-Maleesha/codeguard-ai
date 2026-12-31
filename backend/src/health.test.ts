import { afterAll, describe, expect, it } from "vitest";
import { app } from "./app.js";

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const address = server.address();
if (!address || typeof address === "string") throw new Error("Test server failed to bind");
const baseUrl = `http://127.0.0.1:${address.port}`;

afterAll(() => server.close());

describe("API health", () => {
  it("reports liveness", async () => {
    const response = await fetch(`${baseUrl}/health/live`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", service: "codeguard-api" });
  });

  it("returns a consistent not-found response", async () => {
    const response = await fetch(`${baseUrl}/api/v1/no-such-route`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});
