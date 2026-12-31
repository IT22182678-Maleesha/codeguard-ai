import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";
import { getAnalysisQueue } from "../analysis/queue.js";
import { env } from "../config/env.js";

const requestSchema = z.object({
  filePath: z.string().min(1).max(120).regex(/^[A-Za-z0-9_.-]+$/),
  language: z.enum(["javascript", "typescript", "python"]),
  sourceCode: z.string().min(1).max(100_000),
  consentedAI: z.boolean().default(false),
});

const submissionLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false });
export const analysisRouter = Router();
analysisRouter.use(requireAuth);

analysisRouter.get("/capabilities", (_request, response) => {
  response.json({ data: { aiReviewAvailable: Boolean(env.OPENAI_API_KEY) } });
});

analysisRouter.get("/", async (request, response) => {
  try {
    const reviews = await prisma.codeReview.findMany({
      where: { userId: request.authUser!.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, title: true, status: true, language: true, createdAt: true, completedAt: true, _count: { select: { issues: true } }, score: { select: { overall: true } } },
    });
    response.json({ data: { reviews } });
  } catch {
    response.status(503).json({ error: { code: "REVIEWS_UNAVAILABLE", message: "Review history is temporarily unavailable." } });
  }
});

analysisRouter.post("/", submissionLimiter, async (request, response) => {
  const input = requestSchema.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Provide a supported file name, language, and source under 100 KB." } });
    return;
  }
  if (Buffer.byteLength(input.data.sourceCode, "utf8") > 100_000) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Source code must be at most 100 KB when encoded as UTF-8." } });
    return;
  }
  if (input.data.consentedAI && !env.OPENAI_API_KEY) {
    response.status(503).json({ error: { code: "AI_REVIEW_UNAVAILABLE", message: "Optional AI review is not configured. Local static analysis remains available." } });
    return;
  }

  const lineCount = input.data.sourceCode.split("\n").length;
  try {
    const review = await prisma.codeReview.create({
      data: {
        userId: request.authUser!.id,
        title: input.data.filePath,
        status: "QUEUED",
        language: input.data.language,
        consentedAI: input.data.consentedAI,
        consentedAIAt: input.data.consentedAI ? new Date() : null,
        files: { create: { path: input.data.filePath, language: input.data.language, sourceCode: input.data.sourceCode, lineCount } },
        job: { create: { status: "QUEUED" } },
      },
      include: { files: { select: { id: true } } },
    });
    try {
      await getAnalysisQueue().add("analyze-source", {
        reviewId: review.id,
        userId: request.authUser!.id,
        fileId: review.files[0]!.id,
        filePath: input.data.filePath,
        language: input.data.language,
        sourceCode: input.data.sourceCode,
        consentedAI: input.data.consentedAI,
      }, { jobId: review.id });
    } catch {
      await prisma.$transaction([
        prisma.analysisJob.update({ where: { reviewId: review.id }, data: { status: "FAILED", errorCode: "QUEUE_UNAVAILABLE", finishedAt: new Date() } }),
        prisma.codeReview.update({ where: { id: review.id }, data: { status: "FAILED" } }),
      ]);
      response.status(503).json({ error: { code: "QUEUE_UNAVAILABLE", message: "Analysis could not be queued. Try again shortly." } });
      return;
    }
    response.status(202).json({ data: { reviewId: review.id, status: "QUEUED" } });
  } catch {
    response.status(503).json({ error: { code: "ANALYSIS_UNAVAILABLE", message: "Analysis could not be started." } });
  }
});

analysisRouter.get("/:id", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  try {
    const review = await prisma.codeReview.findFirst({
      where: { id: id.data, userId: request.authUser!.id },
      include: { files: true, issues: { orderBy: [{ startLine: "asc" }, { createdAt: "asc" }] }, job: true, score: true },
    });
    if (!review) {
      response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
      return;
    }
    response.json({ data: { review } });
  } catch {
    response.status(503).json({ error: { code: "REVIEW_UNAVAILABLE", message: "Review is temporarily unavailable." } });
  }
});

analysisRouter.delete("/:id", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  const review = await prisma.codeReview.findFirst({ where: { id: id.data, userId: request.authUser!.id }, select: { id: true, status: true } });
  if (!review) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  if (review.status === "PROCESSING") {
    response.status(409).json({ error: { code: "ANALYSIS_IN_PROGRESS", message: "This review is already processing." } });
    return;
  }
  try {
    const job = await getAnalysisQueue().getJob(review.id);
    if (job && (await job.getState()) === "active") {
      response.status(409).json({ error: { code: "ANALYSIS_IN_PROGRESS", message: "This review is already processing." } });
      return;
    }
    if (job) await job.remove();
    await prisma.codeReview.update({ where: { id: review.id }, data: { status: "CANCELLED", job: { update: { status: "CANCELLED", finishedAt: new Date() } } } });
    response.status(204).end();
  } catch {
    response.status(503).json({ error: { code: "CANCELLATION_UNAVAILABLE", message: "Analysis could not be cancelled." } });
  }
});

analysisRouter.delete("/:id/purge", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  const review = await prisma.codeReview.findFirst({ where: { id: id.data, userId: request.authUser!.id }, select: { id: true, status: true } });
  if (!review) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  if (review.status === "PROCESSING") {
    response.status(409).json({ error: { code: "ANALYSIS_IN_PROGRESS", message: "Wait for analysis to finish before deleting this review." } });
    return;
  }
  try {
    if (review.status === "QUEUED") {
      const job = await getAnalysisQueue().getJob(review.id);
      if (job && (await job.getState()) === "active") {
        response.status(409).json({ error: { code: "ANALYSIS_IN_PROGRESS", message: "Wait for analysis to finish before deleting this review." } });
        return;
      }
      if (job) await job.remove();
    }
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: request.authUser!.id, sourceId: review.id } }),
      prisma.codeReview.delete({ where: { id: review.id } }),
    ]);
    response.status(204).end();
  } catch {
    response.status(503).json({ error: { code: "REVIEW_DELETE_UNAVAILABLE", message: "Review data could not be deleted. Try again shortly." } });
  }
});
