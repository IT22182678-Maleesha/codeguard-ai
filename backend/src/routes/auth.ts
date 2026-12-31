import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";
import { createAccessToken, createRefreshToken, hashToken, verifyRefreshToken } from "../security/tokens.js";
import { emailService } from "../services/email.js";

const credentialsSchema = z.object({
  email: z.email().max(254).transform((email) => email.trim().toLowerCase()),
  password: z.string().min(12).max(128),
});
const registrationSchema = credentialsSchema.extend({
  displayName: z.string().trim().min(2).max(80),
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many sign-in attempts. Try again later." } },
});

export const authRouter = Router();

function setRefreshCookie(response: import("express").Response, token: string): void {
  response.cookie("codeguard_refresh", token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(response: import("express").Response): void {
  response.clearCookie("codeguard_refresh", {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
  });
}

function originIsAllowed(request: import("express").Request): boolean {
  const origin = request.header("origin");
  return !origin || origin === env.FRONTEND_URL;
}

authRouter.post("/register", authLimiter, async (request, response) => {
  const input = registrationSchema.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Check the submitted account details." } });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(input.data.password, 12);
    const user = await prisma.user.create({
      data: { email: input.data.email, displayName: input.data.displayName, passwordHash },
      select: { id: true, email: true, displayName: true, platformRole: true },
    });
    const verificationToken = randomBytes(32).toString("base64url");
    await prisma.emailVerificationToken.create({
      data: { userId: user.id, tokenHash: hashToken(verificationToken), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
    try {
      await emailService.sendVerification(user.email, verificationToken);
    } catch {
      console.error(JSON.stringify({ event: "verification_email_delivery_failed" }));
    }
    if (env.EMAIL_VERIFICATION_REQUIRED) {
    response.status(201).json({ data: { user, accessToken: null, requiresEmailVerification: true } });
      return;
    }
    const sessionId = randomUUID();
    const refreshToken = await createRefreshToken(user.id, sessionId);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await prisma.refreshSession.create({ data: { id: sessionId, userId: user.id, tokenHash: hashToken(refreshToken), expiresAt } });
    setRefreshCookie(response, refreshToken);
    response.status(201).json({ data: { user, accessToken: await createAccessToken(user.id, sessionId) } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      response.status(409).json({ error: { code: "EMAIL_IN_USE", message: "An account with this email already exists." } });
      return;
    }
    response.status(500).json({ error: { code: "REGISTRATION_FAILED", message: "The account could not be created." } });
  }
});

authRouter.post("/login", authLimiter, async (request, response) => {
  const input = credentialsSchema.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter a valid email and password." } });
    return;
  }
  try {
    const user = await prisma.user.findUnique({ where: { email: input.data.email } });
    if (!user || user.suspendedAt || !(await bcrypt.compare(input.data.password, user.passwordHash))) {
      response.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." } });
      return;
    }
    if (env.EMAIL_VERIFICATION_REQUIRED && !user.emailVerifiedAt) {
      response.status(403).json({ error: { code: "EMAIL_NOT_VERIFIED", message: "Verify your email before signing in." } });
      return;
    }
    const sessionId = randomUUID();
    const refreshToken = await createRefreshToken(user.id, sessionId);
    await prisma.refreshSession.create({
      data: { id: sessionId, userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });
    setRefreshCookie(response, refreshToken);
    response.json({ data: { user: { id: user.id, email: user.email, displayName: user.displayName, platformRole: user.platformRole }, accessToken: await createAccessToken(user.id, sessionId) } });
  } catch {
    response.status(503).json({ error: { code: "AUTH_UNAVAILABLE", message: "Sign in is temporarily unavailable." } });
  }
});

authRouter.post("/verify-email", authLimiter, async (request, response) => {
  const parsed = z.object({ token: z.string().min(32).max(128) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_VERIFICATION", message: "This verification link is invalid or expired." } });
    return;
  }
  const now = new Date();
  const verified = await prisma.$transaction(async (tx) => {
    const token = await tx.emailVerificationToken.findFirst({ where: { tokenHash: hashToken(parsed.data.token), usedAt: null, expiresAt: { gt: now } }, select: { id: true, userId: true } });
    if (!token) return false;
    const consumed = await tx.emailVerificationToken.updateMany({ where: { id: token.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (consumed.count !== 1) return false;
    await tx.user.update({ where: { id: token.userId }, data: { emailVerifiedAt: now } });
    return true;
  });
  if (!verified) {
    response.status(400).json({ error: { code: "INVALID_VERIFICATION", message: "This verification link is invalid or expired." } });
    return;
  }
  response.json({ data: { verified: true } });
});

authRouter.post("/resend-verification", authLimiter, async (request, response) => {
  const parsed = z.object({ email: z.email().max(254).transform((value) => value.trim().toLowerCase()) }).safeParse(request.body);
  if (parsed.success) {
    try {
      const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, email: true, emailVerifiedAt: true } });
      if (user && !user.emailVerifiedAt) {
        const token = randomBytes(32).toString("base64url");
        await prisma.emailVerificationToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
        await prisma.emailVerificationToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
        await emailService.sendVerification(user.email, token);
      }
    } catch {
      console.error(JSON.stringify({ event: "verification_email_request_failed" }));
    }
  }
  response.status(202).json({ data: { message: "If the account needs verification, an email will be sent." } });
});

authRouter.post("/forgot-password", authLimiter, async (request, response) => {
  const parsed = z.object({ email: z.email().max(254).transform((value) => value.trim().toLowerCase()) }).safeParse(request.body);
  if (parsed.success) {
    try {
      const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, email: true, suspendedAt: true } });
      if (user && !user.suspendedAt) {
        const token = randomBytes(32).toString("base64url");
        await prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
        await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
        await emailService.sendPasswordReset(user.email, token);
      }
    } catch {
      console.error(JSON.stringify({ event: "password_reset_request_failed" }));
    }
  }
  response.status(202).json({ data: { message: "If the account exists, password reset instructions will be sent." } });
});

authRouter.post("/reset-password", authLimiter, async (request, response) => {
  const parsed = z.object({ token: z.string().min(32).max(128), password: z.string().min(12).max(128) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_RESET", message: "The reset link or new password is invalid." } });
    return;
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const now = new Date();
  const reset = await prisma.$transaction(async (tx) => {
    const token = await tx.passwordResetToken.findFirst({ where: { tokenHash: hashToken(parsed.data.token), usedAt: null, expiresAt: { gt: now } }, select: { id: true, userId: true } });
    if (!token) return false;
    const consumed = await tx.passwordResetToken.updateMany({ where: { id: token.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (consumed.count !== 1) return false;
    await tx.user.update({ where: { id: token.userId }, data: { passwordHash } });
    await tx.refreshSession.updateMany({ where: { userId: token.userId, revokedAt: null }, data: { revokedAt: now } });
    return true;
  });
  if (!reset) {
    response.status(400).json({ error: { code: "INVALID_RESET", message: "The reset link or new password is invalid." } });
    return;
  }
  response.status(204).end();
});

authRouter.post("/refresh", authLimiter, async (request, response) => {
  if (!originIsAllowed(request)) {
    response.status(403).json({ error: { code: "ORIGIN_REJECTED", message: "Request origin is not allowed." } });
    return;
  }
  const token = request.cookies.codeguard_refresh;
  if (typeof token !== "string") {
    response.status(401).json({ error: { code: "SESSION_EXPIRED", message: "Sign in again to continue." } });
    return;
  }
  try {
    const { userId, sessionId } = await verifyRefreshToken(token);
    const nextSessionId = randomUUID();
    const nextToken = await createRefreshToken(userId, nextSessionId);
    const now = new Date();
    const rotated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshSession.updateMany({
        where: { id: sessionId, userId, tokenHash: hashToken(token), revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (claimed.count !== 1) return false;
      const user = await tx.user.findFirst({ where: { id: userId, suspendedAt: null }, select: { id: true } });
      if (!user) return false;
      await tx.refreshSession.create({ data: { id: nextSessionId, userId, tokenHash: hashToken(nextToken), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } });
      return true;
    });
    if (!rotated) {
      clearRefreshCookie(response);
      response.status(401).json({ error: { code: "SESSION_EXPIRED", message: "Sign in again to continue." } });
      return;
    }
    setRefreshCookie(response, nextToken);
    response.json({ data: { accessToken: await createAccessToken(userId, nextSessionId) } });
  } catch {
    clearRefreshCookie(response);
    response.status(401).json({ error: { code: "SESSION_EXPIRED", message: "Sign in again to continue." } });
  }
});

authRouter.post("/logout", async (request, response) => {
  if (!originIsAllowed(request)) {
    response.status(403).json({ error: { code: "ORIGIN_REJECTED", message: "Request origin is not allowed." } });
    return;
  }
  const token = request.cookies.codeguard_refresh;
  if (typeof token === "string") {
    try {
      const { userId, sessionId } = await verifyRefreshToken(token);
      await prisma.refreshSession.updateMany({ where: { id: sessionId, userId, tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
    } catch {
      // Logout remains idempotent for expired or malformed cookies.
    }
  }
  clearRefreshCookie(response);
  response.status(204).end();
});

authRouter.get("/me", requireAuth, (request, response) => {
  response.json({ data: { user: request.authUser } });
});

authRouter.get("/sessions", requireAuth, async (request, response) => {
  try {
    const sessions = await prisma.refreshSession.findMany({
      where: { userId: request.authUser!.id, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    });
    response.json({ data: { sessions, currentSessionId: request.authSessionId } });
  } catch {
    response.status(503).json({ error: { code: "SESSION_UNAVAILABLE", message: "Sessions are temporarily unavailable." } });
  }
});

authRouter.delete("/sessions/:id", requireAuth, async (request, response) => {
  const sessionId = z.uuid().safeParse(request.params.id);
  if (!sessionId.success) {
    response.status(400).json({ error: { code: "INVALID_SESSION", message: "Session id is invalid." } });
    return;
  }
  await prisma.refreshSession.updateMany({ where: { id: sessionId.data, userId: request.authUser!.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (sessionId.data === request.authSessionId) clearRefreshCookie(response);
  response.status(204).end();
});

authRouter.delete("/sessions", requireAuth, async (request, response) => {
  await prisma.refreshSession.updateMany({ where: { userId: request.authUser!.id, revokedAt: null }, data: { revokedAt: new Date() } });
  clearRefreshCookie(response);
  response.status(204).end();
});
