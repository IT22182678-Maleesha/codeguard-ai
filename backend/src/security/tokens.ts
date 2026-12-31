import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";

const issuer = "codeguard-ai";
const audience = "codeguard-api";
const accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const refreshKey = new TextEncoder().encode(env.JWT_REFRESH_SECRET);

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createAccessToken(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ typ: "access", sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(accessKey);
}

export async function createRefreshToken(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ typ: "refresh", sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(refreshKey);
}

export async function verifyAccessToken(token: string): Promise<{ userId: string; sessionId: string }> {
  const { payload } = await jwtVerify(token, accessKey, { issuer, audience });
  if (payload.typ !== "access" || !payload.sub || typeof payload.sid !== "string") throw new Error("Invalid access token");
  return { userId: payload.sub, sessionId: payload.sid };
}

export async function verifyRefreshToken(token: string): Promise<{ userId: string; sessionId: string }> {
  const { payload } = await jwtVerify(token, refreshKey, { issuer, audience });
  if (payload.typ !== "refresh" || !payload.sub || typeof payload.sid !== "string") {
    throw new Error("Invalid refresh token");
  }
  return { userId: payload.sub, sessionId: payload.sid };
}
