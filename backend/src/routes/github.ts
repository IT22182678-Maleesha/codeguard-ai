import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response as ExpressResponse } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";
import { decryptIntegrationToken, encryptIntegrationToken, hasValidIntegrationTokenKey } from "../security/integration-token.js";

const stateCookie = "codeguard_github_oauth";
const cookiePath = "/api/v1/integrations/github/callback";
const githubApi = "https://api.github.com";
const githubConfigured = Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && hasValidIntegrationTokenKey());
const stateSchema = z.object({ userId: z.cuid(), state: z.string().min(32), verifier: z.string().min(43), expiresAt: z.number().int() });

export function verifyGitHubWebhookSignature(payload: Buffer, secret: string, signature: string | undefined): boolean {
  if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`);
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function githubWebhookHandler(request: Request, response: ExpressResponse): Promise<void> {
  if (!env.GITHUB_WEBHOOK_SECRET) {
    response.status(503).json({ error: { code: "WEBHOOK_NOT_CONFIGURED", message: "GitHub webhook signing is not configured." } });
    return;
  }
  if (!Buffer.isBuffer(request.body) || request.body.length === 0 || !verifyGitHubWebhookSignature(request.body, env.GITHUB_WEBHOOK_SECRET, request.header("x-hub-signature-256"))) {
    response.status(401).json({ error: { code: "INVALID_WEBHOOK_SIGNATURE", message: "Webhook signature is invalid." } });
    return;
  }
  const deliveryId = z.string().uuid().safeParse(request.header("x-github-delivery"));
  const eventName = z.string().min(1).max(80).safeParse(request.header("x-github-event"));
  let decoded: unknown;
  try { decoded = JSON.parse(request.body.toString("utf8")); } catch {
    response.status(400).json({ error: { code: "INVALID_WEBHOOK", message: "Webhook payload is not valid JSON." } });
    return;
  }
  const payload = z.object({
    action: z.string().max(80).optional(),
    repository: z.object({ id: z.number().int().positive() }).optional(),
    number: z.number().int().positive().optional(),
  }).passthrough().safeParse(decoded);
  if (!deliveryId.success || !eventName.success || !payload.success) {
    response.status(400).json({ error: { code: "INVALID_WEBHOOK", message: "Webhook metadata is invalid." } });
    return;
  }
  try {
    await prisma.gitHubWebhookDelivery.create({ data: {
      deliveryId: deliveryId.data,
      eventName: eventName.data,
      action: payload.data.action ?? null,
      repositoryExternalId: payload.data.repository ? String(payload.data.repository.id) : null,
      pullRequestNumber: eventName.data === "pull_request" ? payload.data.number ?? null : null,
    } });
    response.status(202).json({ data: { accepted: true } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      response.status(202).json({ data: { accepted: true, duplicate: true } });
      return;
    }
    response.status(503).json({ error: { code: "WEBHOOK_UNAVAILABLE", message: "Webhook delivery could not be recorded." } });
  }
}

function encodeState(payload: z.infer<typeof stateSchema>): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", env.JWT_REFRESH_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

function decodeState(value: string): z.infer<typeof stateSchema> | null {
  const [encoded, received, extra] = value.split(".");
  if (!encoded || !received || extra) return null;
  const expected = createHmac("sha256", env.JWT_REFRESH_SECRET).update(encoded).digest();
  let actual: Buffer;
  try { actual = Buffer.from(received, "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = stateSchema.safeParse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    return parsed.success && parsed.data.expiresAt > Date.now() ? parsed.data : null;
  } catch { return null; }
}

async function githubFetch(path: string, token: string): Promise<globalThis.Response> {
  return fetch(`${githubApi}${path}`, {
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28" },
    signal: AbortSignal.timeout(10_000),
  });
}

async function getGithubAccessToken(integration: { id: string; accessTokenCiphertext: string; refreshTokenCiphertext: string | null; accessTokenExpiresAt: Date | null }): Promise<string> {
  if (!integration.accessTokenExpiresAt || integration.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
    return decryptIntegrationToken(integration.accessTokenCiphertext);
  }
  if (!integration.refreshTokenCiphertext || !githubConfigured) throw new Error("GitHub authorization expired");
  const refreshed = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST", headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, grant_type: "refresh_token", refresh_token: decryptIntegrationToken(integration.refreshTokenCiphertext) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!refreshed.ok) throw new Error("GitHub token refresh failed");
  const payload = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), expires_in: z.number().positive().optional(), refresh_token_expires_in: z.number().positive().optional(), scope: z.string().optional(), token_type: z.string() }).parse(await refreshed.json());
  const accessTokenExpiresAt = payload.expires_in ? new Date(Date.now() + payload.expires_in * 1000) : null;
  await prisma.gitHubIntegration.update({ where: { id: integration.id }, data: {
    accessTokenCiphertext: encryptIntegrationToken(payload.access_token),
    refreshTokenCiphertext: payload.refresh_token ? encryptIntegrationToken(payload.refresh_token) : integration.refreshTokenCiphertext,
    accessTokenExpiresAt,
    ...(payload.scope !== undefined ? { scopes: payload.scope } : {}),
  } });
  return payload.access_token;
}

export const githubRouter = Router();

githubRouter.get("/status", requireAuth, async (request, response) => {
  const integration = await prisma.gitHubIntegration.findUnique({ where: { userId: request.authUser!.id }, select: { login: true, scopes: true, updatedAt: true } });
  response.json({ data: { configured: githubConfigured, connected: Boolean(integration), integration } });
});

githubRouter.post("/connect", requireAuth, (request, response) => {
  if (!githubConfigured) {
    response.status(503).json({ error: { code: "GITHUB_NOT_CONFIGURED", message: "GitHub OAuth credentials and token encryption key are not configured." } });
    return;
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  response.cookie(stateCookie, encodeState({ userId: request.authUser!.id, state, verifier, expiresAt: Date.now() + 10 * 60_000 }), {
    httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: cookiePath, maxAge: 10 * 60_000,
  });
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", env.GITHUB_CALLBACK_URL);
  authorize.searchParams.set("scope", "read:user repo offline_access");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  response.json({ data: { authorizeUrl: authorize.toString() } });
});

githubRouter.get("/callback", async (request, response) => {
  const returnTo = new URL("/repositories", env.FRONTEND_URL);
  const signedState = typeof request.cookies?.[stateCookie] === "string" ? decodeState(request.cookies[stateCookie]) : null;
  response.clearCookie(stateCookie, { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: cookiePath });
  const code = z.string().min(1).max(4096).safeParse(request.query.code);
  const returnedState = z.string().min(32).max(128).safeParse(request.query.state);
  if (!githubConfigured || !signedState || !code.success || !returnedState.success || signedState.state !== returnedState.data) {
    returnTo.searchParams.set("github", "failed");
    response.redirect(303, returnTo.toString());
    return;
  }
  try {
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST", headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: code.data, redirect_uri: env.GITHUB_CALLBACK_URL, code_verifier: signedState.verifier }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) throw new Error("GitHub token exchange failed");
    const tokenPayload = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), expires_in: z.number().positive().optional(), scope: z.string().default(""), token_type: z.string() }).parse(await tokenResponse.json());
    const profileResponse = await githubFetch("/user", tokenPayload.access_token);
    if (!profileResponse.ok) throw new Error("GitHub profile lookup failed");
    const profile = z.object({ id: z.number().int().positive(), login: z.string().min(1).max(100) }).parse(await profileResponse.json());
    await prisma.gitHubIntegration.upsert({
      where: { userId: signedState.userId },
      create: { userId: signedState.userId, githubUserId: String(profile.id), login: profile.login, accessTokenCiphertext: encryptIntegrationToken(tokenPayload.access_token), refreshTokenCiphertext: tokenPayload.refresh_token ? encryptIntegrationToken(tokenPayload.refresh_token) : null, accessTokenExpiresAt: tokenPayload.expires_in ? new Date(Date.now() + tokenPayload.expires_in * 1000) : null, scopes: tokenPayload.scope },
      update: { githubUserId: String(profile.id), login: profile.login, accessTokenCiphertext: encryptIntegrationToken(tokenPayload.access_token), refreshTokenCiphertext: tokenPayload.refresh_token ? encryptIntegrationToken(tokenPayload.refresh_token) : null, accessTokenExpiresAt: tokenPayload.expires_in ? new Date(Date.now() + tokenPayload.expires_in * 1000) : null, scopes: tokenPayload.scope },
    });
    returnTo.searchParams.set("github", "connected");
  } catch {
    returnTo.searchParams.set("github", "failed");
  }
  response.redirect(303, returnTo.toString());
});

githubRouter.get("/repositories", requireAuth, async (request, response) => {
  const integration = await prisma.gitHubIntegration.findUnique({ where: { userId: request.authUser!.id } });
  if (!integration) {
    response.status(409).json({ error: { code: "GITHUB_NOT_CONNECTED", message: "Connect GitHub before loading repositories." } });
    return;
  }
  try {
    const reposResponse = await githubFetch("/user/repos?per_page=100&sort=updated", await getGithubAccessToken(integration));
    if (!reposResponse.ok) throw new Error("GitHub repository request failed");
    const repos = z.array(z.object({ id: z.number().int().positive(), full_name: z.string(), private: z.boolean(), default_branch: z.string().nullable() })).parse(await reposResponse.json());
    response.json({ data: { repositories: repos.map((repo) => ({ externalId: String(repo.id), fullName: repo.full_name, private: repo.private, defaultBranch: repo.default_branch })) } });
  } catch {
    response.status(502).json({ error: { code: "GITHUB_UNAVAILABLE", message: "GitHub repositories could not be loaded. Reconnect the account if its authorization expired." } });
  }
});

githubRouter.post("/repositories/link", requireAuth, async (request, response) => {
  const input = z.object({ externalId: z.string().regex(/^\d+$/), fullName: z.string().min(3).max(200), private: z.boolean(), defaultBranch: z.string().max(255).nullable() }).safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Choose a valid GitHub repository." } });
    return;
  }
  const integration = await prisma.gitHubIntegration.findUnique({ where: { userId: request.authUser!.id } });
  if (!integration) {
    response.status(409).json({ error: { code: "GITHUB_NOT_CONNECTED", message: "Connect GitHub before linking a repository." } });
    return;
  }
  try {
    const token = await getGithubAccessToken(integration);
    const verified = await githubFetch(`/repos/${input.data.fullName}`, token);
    if (!verified.ok) {
      response.status(403).json({ error: { code: "REPOSITORY_NOT_ACCESSIBLE", message: "The connected GitHub account cannot access that repository." } });
      return;
    }
    const repository = z.object({ id: z.number().int().positive(), full_name: z.string(), private: z.boolean(), default_branch: z.string().nullable() }).parse(await verified.json());
    if (String(repository.id) !== input.data.externalId) {
      response.status(400).json({ error: { code: "REPOSITORY_MISMATCH", message: "Repository identity did not match GitHub." } });
      return;
    }
    const existing = await prisma.repository.findUnique({ where: { provider_externalId: { provider: "github", externalId: input.data.externalId } }, select: { id: true, workspace: { select: { ownerId: true } } } });
    if (existing && existing.workspace.ownerId !== request.authUser!.id) {
      response.status(409).json({ error: { code: "REPOSITORY_ALREADY_LINKED", message: "This repository is already linked to a different workspace." } });
      return;
    }
    const workspace = await prisma.workspace.findFirst({ where: { ownerId: request.authUser!.id }, orderBy: { createdAt: "asc" } }) ?? await prisma.workspace.create({ data: { ownerId: request.authUser!.id, name: `${request.authUser!.displayName}'s workspace` } });
    const linked = await prisma.repository.upsert({
      where: { provider_externalId: { provider: "github", externalId: input.data.externalId } },
      create: { workspaceId: workspace.id, provider: "github", externalId: input.data.externalId, fullName: repository.full_name, private: repository.private, defaultBranch: repository.default_branch },
      update: { workspaceId: workspace.id, fullName: repository.full_name, private: repository.private, defaultBranch: repository.default_branch },
    });
    response.status(200).json({ data: { repository: linked } });
  } catch {
    response.status(502).json({ error: { code: "GITHUB_UNAVAILABLE", message: "Repository linking failed. Try again later." } });
  }
});

githubRouter.delete("/connection", requireAuth, async (request, response) => {
  await prisma.gitHubIntegration.deleteMany({ where: { userId: request.authUser!.id } });
  response.status(204).end();
});
