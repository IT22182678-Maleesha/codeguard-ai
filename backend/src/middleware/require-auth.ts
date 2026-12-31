import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db.js";
import { verifyAccessToken } from "../security/tokens.js";

export async function requireAuth(request: Request, response: Response, next: NextFunction): Promise<void> {
  const authorization = request.header("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : undefined;
  if (!token) {
    response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Sign in to continue." } });
    return;
  }

  let identity: { userId: string; sessionId: string };
  try {
    identity = await verifyAccessToken(token);
  } catch {
    response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "The access token is invalid or expired." } });
    return;
  }

  try {
    const session = await prisma.refreshSession.findFirst({
      where: { id: identity.sessionId, userId: identity.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { user: { select: { id: true, email: true, displayName: true, platformRole: true, suspendedAt: true } } },
    });
    const user = session?.user;
    if (!user || user.suspendedAt) {
      response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "This account is unavailable." } });
      return;
    }
    request.authUser = { id: user.id, email: user.email, displayName: user.displayName, platformRole: user.platformRole };
    request.authSessionId = identity.sessionId;
    next();
  } catch {
    response.status(503).json({ error: { code: "AUTH_UNAVAILABLE", message: "Authorization is temporarily unavailable." } });
  }
}
