import { createHash } from "node:crypto";
import { Worker, type Job } from "bullmq";
import { prisma } from "../db.js";
import { analysisRedisConnection, analysisQueueName } from "../analysis/queue.js";
import { analyzeSource, calculateQualityScore, type Finding } from "../analysis/analyzer.js";
import { generateAIReview } from "../analysis/ai-review.js";

interface AnalysisJobData {
  reviewId: string;
  userId: string;
  fileId: string;
  filePath: string;
  language: "javascript" | "typescript" | "python";
  sourceCode: string;
  consentedAI: boolean;
}

function fingerprint(reviewId: string, finding: Finding): string {
  return createHash("sha256").update(`${reviewId}:${finding.filePath}:${finding.ruleId}:${finding.startLine}:${finding.title}`).digest("hex");
}

async function processAnalysis(job: Job<AnalysisJobData>): Promise<void> {
  const data = job.data;
  await prisma.$transaction([
    prisma.analysisJob.update({ where: { reviewId: data.reviewId }, data: { status: "PROCESSING", startedAt: new Date(), progress: 10, attempts: job.attemptsMade + 1 } }),
    prisma.codeReview.update({ where: { id: data.reviewId }, data: { status: "PROCESSING" } }),
  ]);
  await job.updateProgress(20);
  const findings = await analyzeSource(data.filePath, data.language, data.sourceCode);
  await job.updateProgress(80);
  const lineCount = data.sourceCode.split("\n").length;
  const quality = calculateQualityScore(findings, lineCount);
  let aiReview: { summary: string; recommendations: string[] } | null = null;
  let aiStatus = data.consentedAI ? "FAILED" : "NOT_REQUESTED";
  if (data.consentedAI) {
    try {
      aiReview = await generateAIReview({ language: data.language, sourceCode: data.sourceCode, findings: findings.map(({ title, severity, description, startLine }) => ({ title, severity, description, startLine })) });
      aiStatus = "COMPLETED";
    } catch (error) {
      console.error(JSON.stringify({ event: "ai_review_failed", reviewId: data.reviewId, errorName: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.issue.deleteMany({ where: { reviewId: data.reviewId } });
    if (findings.length) {
      await tx.issue.createMany({ data: findings.map((finding) => ({
        reviewId: data.reviewId,
        fileId: data.fileId,
        fingerprint: fingerprint(data.reviewId, finding),
        title: finding.title,
        category: finding.category,
        severity: finding.severity,
        startLine: finding.startLine,
        endLine: finding.endLine,
        description: finding.description,
        explanation: finding.explanation,
        suggestedFix: finding.suggestedFix,
        cwe: finding.cwe,
        confidence: finding.confidence,
        source: finding.source,
      })) });
    }
    await tx.qualityScore.upsert({
      where: { reviewId: data.reviewId },
      create: { reviewId: data.reviewId, ...quality },
      update: quality,
    });
    await tx.analysisJob.update({ where: { reviewId: data.reviewId }, data: { status: "COMPLETED", progress: 100, finishedAt: new Date(), errorCode: null } });
    await tx.codeReview.update({ where: { id: data.reviewId }, data: { status: "COMPLETED", completedAt: new Date(), aiStatus, aiSummary: aiReview?.summary ?? null, aiRecommendations: aiReview?.recommendations ?? [] } });
    await tx.notification.upsert({
      where: { userId_kind_sourceId: { userId: data.userId, kind: "review.completed", sourceId: data.reviewId } },
      create: { userId: data.userId, kind: "review.completed", sourceId: data.reviewId, payload: { reviewId: data.reviewId, title: data.filePath, findingCount: findings.length } },
      update: { payload: { reviewId: data.reviewId, title: data.filePath, findingCount: findings.length } },
    });
  });
  await job.updateProgress(100);
}

const worker = new Worker<AnalysisJobData>(analysisQueueName, processAnalysis, { connection: analysisRedisConnection, concurrency: 2, lockDuration: 30_000 });
worker.on("failed", async (job, error) => {
  if (!job || job.attemptsMade < Number(job.opts.attempts ?? 1)) return;
  console.error(JSON.stringify({ event: "analysis_failed", reviewId: job.data.reviewId, errorName: error.name }));
  await prisma.$transaction([
    prisma.analysisJob.updateMany({ where: { reviewId: job.data.reviewId }, data: { status: "FAILED", errorCode: "ANALYZER_FAILED", finishedAt: new Date() } }),
    prisma.codeReview.updateMany({ where: { id: job.data.reviewId }, data: { status: "FAILED" } }),
  ]);
});

async function shutdown(signal: string): Promise<void> {
  console.info(`${signal} received; closing analysis worker`);
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
console.info("CodeGuard analysis worker started");
