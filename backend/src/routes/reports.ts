import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

function csvCell(value: string | number | null | undefined): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

reportsRouter.get("/reviews/:id.csv", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  try {
    const review = await prisma.codeReview.findFirst({ where: { id: id.data, userId: request.authUser!.id }, include: { files: { select: { id: true, path: true } }, issues: { orderBy: [{ startLine: "asc" }, { createdAt: "asc" }] } } });
    if (!review) {
      response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
      return;
    }
    const pathById = new Map(review.files.map((file) => [file.id, file.path]));
    const rows: (string | number | null | undefined)[][] = [["review_id", "review_title", "status", "file", "severity", "category", "finding", "start_line", "end_line", "description", "source"]];
    for (const issue of review.issues) rows.push([review.id, review.title, review.status, issue.fileId ? pathById.get(issue.fileId) ?? "" : "", issue.severity, issue.category, issue.title, issue.startLine, issue.endLine, issue.description, issue.source]);
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    response.setHeader("content-type", "text/csv; charset=utf-8");
    response.setHeader("content-disposition", `attachment; filename="codeguard-review-${review.id}.csv"`);
    response.setHeader("cache-control", "no-store");
    response.send(csv);
  } catch {
    response.status(503).json({ error: { code: "REPORT_UNAVAILABLE", message: "The report could not be generated." } });
  }
});

reportsRouter.get("/reviews/:id.json", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  try {
    const review = await prisma.codeReview.findFirst({ where: { id: id.data, userId: request.authUser!.id }, include: { repository: { select: { fullName: true, defaultBranch: true } }, files: { select: { id: true, path: true, language: true, lineCount: true } }, issues: { orderBy: [{ startLine: "asc" }, { createdAt: "asc" }] }, score: true } });
    if (!review) {
      response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
      return;
    }
    const pathById = new Map(review.files.map((file) => [file.id, file.path]));
    const report = {
      review: { id: review.id, title: review.title, status: review.status, language: review.language, createdAt: review.createdAt, completedAt: review.completedAt, repository: review.repository?.fullName ?? null },
      score: review.score ? { overall: review.score.overall, security: review.score.security, reliability: review.score.reliability, maintainability: review.score.maintainability, performance: review.score.performance, algorithmVersion: review.score.algorithmVersion } : null,
      findings: review.issues.map((issue) => ({ file: issue.fileId ? pathById.get(issue.fileId) ?? null : null, severity: issue.severity, category: issue.category, title: issue.title, startLine: issue.startLine, endLine: issue.endLine, description: issue.description, explanation: issue.explanation, suggestedFix: issue.suggestedFix, cwe: issue.cwe, confidence: issue.confidence, source: issue.source })),
      limitations: ["Static and AI findings may be incomplete or incorrect.", "A high score is not proof that code is secure or bug-free."],
    };
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.setHeader("content-disposition", `attachment; filename="codeguard-review-${review.id}.json"`);
    response.setHeader("cache-control", "no-store");
    response.send(JSON.stringify(report, null, 2));
  } catch {
    response.status(503).json({ error: { code: "REPORT_UNAVAILABLE", message: "The report could not be generated." } });
  }
});

reportsRouter.get("/reviews/:id.md", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
    return;
  }
  try {
    const review = await prisma.codeReview.findFirst({ where: { id: id.data, userId: request.authUser!.id }, include: { repository: { select: { fullName: true } }, files: { select: { id: true, path: true } }, issues: { orderBy: [{ startLine: "asc" }, { createdAt: "asc" }] }, score: true } });
    if (!review) {
      response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Review not found." } });
      return;
    }
    const pathById = new Map(review.files.map((file) => [file.id, file.path]));
    const findings = review.issues.map((issue) => [
      `### ${issue.severity}: ${issue.title}`,
      `- File: ${issue.fileId ? pathById.get(issue.fileId) ?? "unknown" : "unknown"}`,
      `- Lines: ${issue.startLine ?? "file level"}${issue.endLine && issue.endLine !== issue.startLine ? `–${issue.endLine}` : ""}`,
      `- Category: ${issue.category} · Source: ${issue.source}`,
      `- ${issue.description.replaceAll("\n", " ")}`,
      issue.suggestedFix ? `- Suggested fix: ${issue.suggestedFix.replaceAll("\n", " ")}` : "",
    ].filter(Boolean).join("\n")).join("\n\n");
    const markdown = [
      `# Code review: ${review.title.replaceAll("\n", " ")}`,
      `- Review: ${review.id}`,
      `- Status: ${review.status}`,
      `- Language: ${review.language}`,
      `- Repository: ${review.repository?.fullName ?? "Pasted source"}`,
      `- Created: ${review.createdAt.toISOString()}`,
      `- Findings: ${review.issues.length}`,
      review.score ? `- Quality score: ${review.score.overall}/100 (security ${review.score.security}, reliability ${review.score.reliability}, maintainability ${review.score.maintainability}, performance ${review.score.performance})` : "- Quality score: not available",
      "",
      "## Findings",
      findings || "No findings were recorded.",
      "",
      "## Limitations",
      "Findings may be incomplete or incorrect. A high score is not proof that code is secure or bug-free.",
    ].join("\n");
    response.setHeader("content-type", "text/markdown; charset=utf-8");
    response.setHeader("content-disposition", `attachment; filename="codeguard-review-${review.id}.md"`);
    response.setHeader("cache-control", "no-store");
    response.send(markdown);
  } catch {
    response.status(503).json({ error: { code: "REPORT_UNAVAILABLE", message: "The report could not be generated." } });
  }
});
