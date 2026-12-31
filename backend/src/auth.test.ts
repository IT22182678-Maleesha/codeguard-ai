import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "./app.js";

describe("authentication routes", () => {
  it("validates registration before creating an account", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({ email: "bad", password: "short", displayName: "D" });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("protects the current-user endpoint", async () => {
    const response = await request(app).get("/api/v1/auth/me");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("protects dashboard data", async () => {
    const response = await request(app).get("/api/v1/dashboard/summary");
    expect(response.status).toBe(401);
  });

  it("rejects refresh requests from a foreign origin", async () => {
    const response = await request(app).post("/api/v1/auth/refresh").set("Origin", "https://attacker.example");
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_REJECTED");
  });

  it("reports that signed GitHub webhooks are unavailable until configured", async () => {
    const response = await request(app).post("/api/v1/integrations/github/webhook").set("Content-Type", "application/json").send(Buffer.from("{}"));
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("WEBHOOK_NOT_CONFIGURED");
  });
});
