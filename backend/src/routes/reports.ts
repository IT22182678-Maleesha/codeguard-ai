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
