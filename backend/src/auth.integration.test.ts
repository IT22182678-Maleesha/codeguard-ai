import { afterAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { app } from "./app.js";
import { prisma } from "./db.js";
import { createAccessToken, hashToken } from "./security/tokens.js";

const describeDatabase = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const email = `auth-${crypto.randomUUID()}@example.test`;
const password = "CorrectHorseBatteryStaple42!";
let userId: string | undefined;
let reviewOwnerId: string | undefined;
let foreignUserId: string | undefined;
let workspaceId: string | undefined;
let inviteeUserId: string | undefined;

function cookieHeader(response: request.Response): string {
  const cookie = response.headers["set-cookie"]?.[0];
  if (!cookie) throw new Error("Authentication response did not set a refresh cookie");
  return cookie.split(";")[0]!;
}

describeDatabase("database-backed authentication", () => {
  afterAll(async () => {
    if (userId) await prisma.codeReview.deleteMany({ where: { userId } });
    if (reviewOwnerId) await prisma.codeReview.deleteMany({ where: { userId: reviewOwnerId } });
    if (foreignUserId) await prisma.codeReview.deleteMany({ where: { userId: foreignUserId } });
    if (workspaceId) await prisma.workspace.delete({ where: { id: workspaceId } });
    if (inviteeUserId) await prisma.user.delete({ where: { id: inviteeUserId } });
    if (foreignUserId) await prisma.user.delete({ where: { id: foreignUserId } });
    if (reviewOwnerId) await prisma.user.delete({ where: { id: reviewOwnerId } });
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
    const githubStatus = await request(app).get("/api/v1/integrations/github/status").set("Authorization", `Bearer ${registration.body.data.accessToken}`);
    expect(githubStatus.status).toBe(200);
    expect(githubStatus.body.data.configured).toBe(false);
    expect((await request(app).post("/api/v1/integrations/github/connect").set("Authorization", `Bearer ${registration.body.data.accessToken}`)).status).toBe(503);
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

  it("keeps review history and review details scoped to the owning account", async () => {
    const owner = await prisma.user.create({ data: { email: `review-owner-${crypto.randomUUID()}@example.test`, passwordHash: "test-only", displayName: "Review Owner" } });
    reviewOwnerId = owner.id;
    const ownerSession = await prisma.refreshSession.create({ data: { userId: owner.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 60_000) } });
    const ownerToken = await createAccessToken(owner.id, ownerSession.id);
    const ownReview = await prisma.codeReview.create({ data: { userId: reviewOwnerId, title: "private.ts", status: "COMPLETED", language: "typescript", issues: { create: { fingerprint: "csv-injection-test", title: "=1+1", category: "security", severity: "HIGH", description: "@SUM(A1:A2)", source: "test" } } } });
    const foreignEmail = `other-${crypto.randomUUID()}@example.test`;
    const foreignUser = await prisma.user.create({ data: { email: foreignEmail, passwordHash: "test-only", displayName: "Other Developer" } });
    foreignUserId = foreignUser.id;
    const foreignSession = await prisma.refreshSession.create({ data: { userId: foreignUser.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 60_000) } });
    const foreignToken = await createAccessToken(foreignUser.id, foreignSession.id);

    const createdWorkspace = await request(app).post("/api/v1/workspaces").set("Authorization", `Bearer ${ownerToken}`).send({ name: "Review platform team" });
    expect(createdWorkspace.status).toBe(201);
    workspaceId = createdWorkspace.body.data.workspace.id as string;
    expect(createdWorkspace.body.data.workspace.members).toEqual([expect.objectContaining({ userId: owner.id, role: "OWNER" })]);
    const ownerWorkspaces = await request(app).get("/api/v1/workspaces").set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerWorkspaces.body.data.workspaces.map((workspace: { id: string }) => workspace.id)).toContain(workspaceId);
    const foreignWorkspaces = await request(app).get("/api/v1/workspaces").set("Authorization", `Bearer ${foreignToken}`);
    expect(foreignWorkspaces.body.data.workspaces).toEqual([]);
    expect((await request(app).get(`/api/v1/workspaces/${workspaceId}`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    expect((await request(app).patch(`/api/v1/workspaces/${workspaceId}`).set("Authorization", `Bearer ${foreignToken}`).send({ name: "Stolen workspace" })).status).toBe(404);
    const renamedWorkspace = await request(app).patch(`/api/v1/workspaces/${workspaceId}`).set("Authorization", `Bearer ${ownerToken}`).send({ name: "Secure review team" });
    expect(renamedWorkspace.status).toBe(200);
    expect(renamedWorkspace.body.data.workspace.name).toBe("Secure review team");
    expect((await request(app).post("/api/v1/workspaces").set("Authorization", `Bearer ${ownerToken}`).send({ name: "x" })).status).toBe(400);
    const inviteEmail = `invited-${crypto.randomUUID()}@example.test`;
    expect((await request(app).post(`/api/v1/workspaces/${workspaceId}/invitations`).set("Authorization", `Bearer ${foreignToken}`).send({ email: inviteEmail })).status).toBe(404);
    const sentInvitation = await request(app).post(`/api/v1/workspaces/${workspaceId}/invitations`).set("Authorization", `Bearer ${ownerToken}`).send({ email: inviteEmail, role: "VIEWER" });
    expect(sentInvitation.status).toBe(201);
    expect(sentInvitation.body.data.invitation).toMatchObject({ email: inviteEmail, role: "VIEWER" });
    expect(sentInvitation.body.data.delivery).toBe("manual");
    const inviteUrl = new URL(sentInvitation.body.data.inviteUrl as string);
    const invitationToken = inviteUrl.searchParams.get("token");
    expect(invitationToken).toBeTruthy();
    const pendingInvitations = await request(app).get(`/api/v1/workspaces/${workspaceId}/invitations`).set("Authorization", `Bearer ${ownerToken}`);
    expect(pendingInvitations.body.data.invitations).toEqual([expect.objectContaining({ email: inviteEmail, role: "VIEWER" })]);
    expect((await request(app).get(`/api/v1/workspaces/${workspaceId}/invitations`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    expect((await request(app).post("/api/v1/workspaces/invitations/accept").set("Authorization", `Bearer ${ownerToken}`).send({ token: invitationToken })).status).toBe(403);
    const invitee = await prisma.user.create({ data: { email: inviteEmail, passwordHash: "test-only", displayName: "Invited Reviewer" } });
    inviteeUserId = invitee.id;
    const inviteeSession = await prisma.refreshSession.create({ data: { userId: invitee.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 60_000) } });
    const inviteeToken = await createAccessToken(invitee.id, inviteeSession.id);
    const acceptedInvitation = await request(app).post("/api/v1/workspaces/invitations/accept").set("Authorization", `Bearer ${inviteeToken}`).send({ token: invitationToken });
    expect(acceptedInvitation.status).toBe(201);
    expect(acceptedInvitation.body.data.membership).toEqual({ workspaceId, role: "VIEWER" });
    expect((await request(app).get(`/api/v1/workspaces/${workspaceId}`).set("Authorization", `Bearer ${inviteeToken}`)).status).toBe(200);
    expect((await request(app).patch(`/api/v1/workspaces/${workspaceId}/members/${invitee.id}`).set("Authorization", `Bearer ${inviteeToken}`).send({ role: "MEMBER" })).status).toBe(404);
    expect((await request(app).patch(`/api/v1/workspaces/${workspaceId}/members/${owner.id}`).set("Authorization", `Bearer ${ownerToken}`).send({ role: "MEMBER" })).status).toBe(409);
    expect((await request(app).delete(`/api/v1/workspaces/${workspaceId}/members/${owner.id}`).set("Authorization", `Bearer ${ownerToken}`)).status).toBe(409);
    const promoted = await request(app).patch(`/api/v1/workspaces/${workspaceId}/members/${invitee.id}`).set("Authorization", `Bearer ${ownerToken}`).send({ role: "MAINTAINER" });
    expect(promoted.status).toBe(200);
    if (!foreignUserId) throw new Error("The non-member fixture must exist");
    await prisma.workspaceMember.create({ data: { workspaceId, userId: foreignUserId, role: "MEMBER" } });
    const changedMember = await request(app).patch(`/api/v1/workspaces/${workspaceId}/members/${foreignUserId}`).set("Authorization", `Bearer ${inviteeToken}`).send({ role: "VIEWER" });
    expect(changedMember.status).toBe(200);
    expect((await request(app).patch(`/api/v1/workspaces/${workspaceId}/members/${foreignUserId}`).set("Authorization", `Bearer ${inviteeToken}`).send({ role: "MAINTAINER" })).status).toBe(403);
    expect((await request(app).delete(`/api/v1/workspaces/${workspaceId}/members/${foreignUserId}`).set("Authorization", `Bearer ${inviteeToken}`)).status).toBe(204);
    expect((await request(app).delete(`/api/v1/workspaces/${workspaceId}/members/${invitee.id}`).set("Authorization", `Bearer ${ownerToken}`)).status).toBe(204);
    expect((await request(app).get(`/api/v1/workspaces/${workspaceId}`).set("Authorization", `Bearer ${inviteeToken}`)).status).toBe(404);
    expect((await request(app).post("/api/v1/workspaces/invitations/accept").set("Authorization", `Bearer ${inviteeToken}`).send({ token: invitationToken })).status).toBe(409);
    const revokedInvite = await request(app).post(`/api/v1/workspaces/${workspaceId}/invitations`).set("Authorization", `Bearer ${ownerToken}`).send({ email: `revoked-${crypto.randomUUID()}@example.test` });
    const revokedId = revokedInvite.body.data.invitation.id as string;
    expect((await request(app).delete(`/api/v1/workspaces/${workspaceId}/invitations/${revokedId}`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    expect((await request(app).delete(`/api/v1/workspaces/${workspaceId}/invitations/${revokedId}`).set("Authorization", `Bearer ${ownerToken}`)).status).toBe(204);

    const capabilities = await request(app).get("/api/v1/analysis/capabilities").set("Authorization", `Bearer ${ownerToken}`);
    expect(capabilities.body.data.aiReviewAvailable).toBe(Boolean(process.env.OPENAI_API_KEY));
    if (!process.env.OPENAI_API_KEY) {
      const unavailable = await request(app).post("/api/v1/analysis").set("Authorization", `Bearer ${ownerToken}`).send({ filePath: "private.ts", language: "typescript", sourceCode: "const x = 1;", consentedAI: true });
      expect(unavailable.status).toBe(503);
      expect(unavailable.body.error.code).toBe("AI_REVIEW_UNAVAILABLE");
    }

    const ownList = await request(app).get("/api/v1/analysis").set("Authorization", `Bearer ${ownerToken}`);
    expect(ownList.body.data.reviews.map((review: { id: string }) => review.id)).toContain(ownReview.id);
    const foreignList = await request(app).get("/api/v1/analysis").set("Authorization", `Bearer ${foreignToken}`);
    expect(foreignList.body.data.reviews).toEqual([]);
    expect((await request(app).get(`/api/v1/analysis/${ownReview.id}`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    const ownReport = await request(app).get(`/api/v1/reports/reviews/${ownReview.id}.csv`).set("Authorization", `Bearer ${ownerToken}`);
    expect(ownReport.status).toBe(200);
    expect(ownReport.text).toContain("'=1+1");
    expect((await request(app).get(`/api/v1/reports/reviews/${ownReview.id}.csv`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    const jsonReport = await request(app).get(`/api/v1/reports/reviews/${ownReview.id}.json`).set("Authorization", `Bearer ${ownerToken}`);
    expect(jsonReport.status).toBe(200);
    expect(jsonReport.body.findings[0].title).toBe("=1+1");
    expect(JSON.stringify(jsonReport.body)).not.toContain("sourceCode");
    expect((await request(app).get(`/api/v1/reports/reviews/${ownReview.id}.json`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    const markdownReport = await request(app).get(`/api/v1/reports/reviews/${ownReview.id}.md`).set("Authorization", `Bearer ${ownerToken}`);
    expect(markdownReport.status).toBe(200);
    expect(markdownReport.text).toContain("### HIGH: =1+1");
    expect(markdownReport.text).toContain("Findings may be incomplete or incorrect.");
    expect((await request(app).get(`/api/v1/reports/reviews/${ownReview.id}.md`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    const issueId = (await prisma.issue.findFirstOrThrow({ where: { reviewId: ownReview.id }, select: { id: true } })).id;
    expect((await request(app).patch(`/api/v1/issues/${issueId}/status`).set("Authorization", `Bearer ${foreignToken}`).send({ status: "RESOLVED" })).status).toBe(404);
    const updatedIssue = await request(app).patch(`/api/v1/issues/${issueId}/status`).set("Authorization", `Bearer ${ownerToken}`).send({ status: "RESOLVED" });
    expect(updatedIssue.status).toBe(200);
    expect(updatedIssue.body.data.issue.status).toBe("RESOLVED");
    const resolvedIssues = await request(app).get("/api/v1/issues?status=RESOLVED&severity=HIGH").set("Authorization", `Bearer ${ownerToken}`);
    expect(resolvedIssues.status).toBe(200);
    expect(resolvedIssues.body.data.total).toBeGreaterThanOrEqual(1);
    expect(resolvedIssues.body.data.issues.some((issue: { id: string }) => issue.id === issueId)).toBe(true);
    expect((await request(app).patch(`/api/v1/issues/${issueId}/status`).set("Authorization", `Bearer ${ownerToken}`).send({ status: "INVALID" })).status).toBe(400);
    const oversizedUtf8 = await request(app).post("/api/v1/analysis").set("Authorization", `Bearer ${ownerToken}`).send({ filePath: "unicode.ts", language: "typescript", sourceCode: "é".repeat(50_001) });
    expect(oversizedUtf8.status).toBe(400);
    expect((await request(app).delete(`/api/v1/analysis/${ownReview.id}/purge`).set("Authorization", `Bearer ${foreignToken}`)).status).toBe(404);
    expect((await request(app).delete(`/api/v1/analysis/${ownReview.id}/purge`).set("Authorization", `Bearer ${ownerToken}`)).status).toBe(204);
    expect((await request(app).get(`/api/v1/analysis/${ownReview.id}`).set("Authorization", `Bearer ${ownerToken}`)).status).toBe(404);
  });
});
