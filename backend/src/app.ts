import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { prisma } from "./db.js";
import { checkRedis } from "./redis.js";
import { requireAuth } from "./middleware/require-auth.js";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { analysisRouter } from "./routes/analysis.js";
import { githubRouter, githubWebhookHandler } from "./routes/github.js";
import { notificationsRouter } from "./routes/notifications.js";
import { reportsRouter } from "./routes/reports.js";
import { issuesRouter } from "./routes/issues.js";
import { workspacesRouter } from "./routes/workspaces.js";

export const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(cookieParser());
app.post("/api/v1/integrations/github/webhook", express.raw({ type: "application/json", limit: "1mb" }), githubWebhookHandler);
app.use(express.json({ limit: "256kb" }));
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/users", usersRouter);
app.use("/api/v1/analysis", analysisRouter);
app.use("/api/v1/integrations/github", githubRouter);
app.use("/api/v1/notifications", notificationsRouter);
app.use("/api/v1/reports", reportsRouter);
app.use("/api/v1/issues", issuesRouter);
app.use("/api/v1/workspaces", workspacesRouter);

app.get("/health/live", (_request, response) => {
  response.json({ status: "ok", service: "codeguard-api" });
});

app.get("/health/ready", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    response.status(503).json({ status: "not_ready", checks: { database: "unavailable", redis: "unknown" } });
    return;
  }
  try {
    await checkRedis();
    response.json({ status: "ready", checks: { database: "ok", redis: "ok" } });
  } catch {
    response.status(503).json({ status: "not_ready", checks: { database: "ok", redis: "unavailable" } });
  }
});

app.get("/api/v1/dashboard/summary", requireAuth, async (request, response) => {
  try {
    const userId = request.authUser!.id;
    const [reviewCount, issueCount, repositoryCount, recentReviews] = await Promise.all([
      prisma.codeReview.count({ where: { userId } }),
      prisma.issue.count({ where: { review: { userId } } }),
      prisma.repository.count({ where: { workspace: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] } } }),
      prisma.codeReview.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, title: true, status: true, createdAt: true, score: { select: { overall: true } }, _count: { select: { issues: true } } } }),
    ]);
    response.json({ data: { reviewCount, issueCount, repositoryCount, recentReviews } });
  } catch {
    response.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Dashboard data is temporarily unavailable." } });
  }
});

app.use((_request, response) => {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found." } });
});

app.use((error: unknown, _request: express.Request, response: express.Response, next: express.NextFunction) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  console.error(JSON.stringify({ event: "api_error", name: error instanceof Error ? error.name : "UnknownError" }));
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected server error occurred." } });
});
