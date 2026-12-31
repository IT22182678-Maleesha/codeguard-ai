import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";
import { getAnalysisQueue } from "../analysis/queue.js";

const requestSchema = z.object({
  filePath: z.string().min(1).max(120).regex(/^[A-Za-z0-9_.-]+$/),
  language: z.enum(["javascript", "typescript", "python"]),
  sourceCode: z.string().min(1).max(100_000),
});

const submissionLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false });
export const analysisRouter = Router();
analysisRouter.use(requireAuth);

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

  const lineCount = input.data.sourceCode.split("\n").length;
  try {
    const review = await prisma.codeReview.create({
      data: {
        userId: request.authUser!.id,
        title: input.data.filePath,
        status: "QUEUED",
        language: input.data.language,
        consentedAI: false,
        files: { create: { path: input.data.filePath, language: input.data.language, sourceCode: input.data.sourceCode, lineCount } },
        job: { create: { status: "QUEUED" } },
      },
      include: { files: { select: { id: true } } },
    });
    try {
      await getAnalysisQueue().add("analyze-source", {
        reviewId: review.id,
        fileId: review.files[0]!.id,
        filePath: input.data.filePath,
        language: input.data.language,
        sourceCode: input.data.sourceCode,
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
