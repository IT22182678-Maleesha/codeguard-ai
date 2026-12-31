import { afterAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { app } from "./app.js";
import { prisma } from "./db.js";
import { hashToken } from "./security/tokens.js";

const describeDatabase = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const email = `auth-${crypto.randomUUID()}@example.test`;
const password = "CorrectHorseBatteryStaple42!";
let userId: string | undefined;

function cookieHeader(response: request.Response): string {
  const cookie = response.headers["set-cookie"]?.[0];
  if (!cookie) throw new Error("Authentication response did not set a refresh cookie");
  return cookie.split(";")[0]!;
}

describeDatabase("database-backed authentication", () => {
  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("registers, signs in, rotates refresh tokens, and logs out", async () => {
    const registration = await request(app).post("/api/v1/auth/register").send({ email, password, displayName: "Test Developer" });
    expect(registration.status).toBe(201);
    expect(registration.body.data.user.email).toBe(email);
    expect(registration.body.data.user).not.toHaveProperty("passwordHash");
    expect(registration.body.data.accessToken).toBeTypeOf("string");
    userId = registration.body.data.user.id as string;
    const ready = await request(app).get("/health/ready");
    expect([200, 503]).toContain(ready.status);
    expect(ready.body.checks.database).toBe("ok");
    expect(ready.body.checks.redis).toBe(ready.status === 200 ? "ok" : "unavailable");
    const dashboard = await request(app).get("/api/v1/dashboard/summary").set("Authorization", `Bearer ${registration.body.data.accessToken}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data).toEqual({ reviewCount: 0, issueCount: 0, repositoryCount: 0, recentReviews: [] });
    const ownedSessions = await request(app).get("/api/v1/auth/sessions").set("Authorization", `Bearer ${registration.body.data.accessToken}`);
    expect(ownedSessions.status).toBe(200);
    expect(ownedSessions.body.data.sessions).toHaveLength(1);
    const firstCookie = cookieHeader(registration);

    const firstSession = await prisma.refreshSession.findFirstOrThrow({ where: { userId } });
    expect(firstSession.tokenHash).not.toContain(firstCookie.split("=")[1]);

    const login = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    const loginCookie = cookieHeader(login);

    const refresh = await request(app).post("/api/v1/auth/refresh").set("Cookie", loginCookie);
    expect(refresh.status).toBe(200);
    expect(refresh.body.data.accessToken).toBeTypeOf("string");
    const rotatedCookie = cookieHeader(refresh);
    expect(rotatedCookie).not.toBe(loginCookie);
    const rotatedAccessToken = refresh.body.data.accessToken as string;

    const replay = await request(app).post("/api/v1/auth/refresh").set("Cookie", loginCookie);
    expect(replay.status).toBe(401);

    const logout = await request(app).post("/api/v1/auth/logout").set("Cookie", rotatedCookie);
    expect(logout.status).toBe(204);
    expect((await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${rotatedAccessToken}`)).status).toBe(401);
    const expired = await request(app).post("/api/v1/auth/refresh").set("Cookie", rotatedCookie);
    expect(expired.status).toBe(401);
  });

  it("consumes verification and reset tokens once and revokes sessions after reset", async () => {
    if (!userId) throw new Error("The registration test must run first");
    const verification = randomBytes(32).toString("base64url");
    await prisma.emailVerificationToken.create({ data: { userId, tokenHash: hashToken(verification), expiresAt: new Date(Date.now() + 60_000) } });
    const verified = await request(app).post("/api/v1/auth/verify-email").send({ token: verification });
    expect(verified.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).emailVerifiedAt).not.toBeNull();
    expect((await request(app).post("/api/v1/auth/verify-email").send({ token: verification })).status).toBe(400);

    const reset = randomBytes(32).toString("base64url");
    await prisma.passwordResetToken.create({ data: { userId, tokenHash: hashToken(reset), expiresAt: new Date(Date.now() + 60_000) } });
    const changed = await request(app).post("/api/v1/auth/reset-password").send({ token: reset, password: "AnotherSecurePassword42!" });
    expect(changed.status).toBe(204);
    expect(await prisma.refreshSession.count({ where: { userId, revokedAt: null } })).toBe(0);
    expect((await request(app).post("/api/v1/auth/login").send({ email, password })).status).toBe(401);
    expect((await request(app).post("/api/v1/auth/login").send({ email, password: "AnotherSecurePassword42!" })).status).toBe(200);
  });
});
