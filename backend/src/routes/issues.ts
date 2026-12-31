import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";

export const issuesRouter = Router();
issuesRouter.use(requireAuth);

const issueStatus = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "FALSE_POSITIVE", "ACCEPTED_RISK"]);
const issueSeverity = z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]);

issuesRouter.get("/", async (request, response) => {
  const input = z.object({
    status: issueStatus.optional(),
    severity: issueSeverity.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  }).safeParse(request.query);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Issue filters are invalid." } });
    return;
  }
  try {
    const where = {
      review: { userId: request.authUser!.id },
      ...(input.data.status ? { status: input.data.status } : {}),
      ...(input.data.severity ? { severity: input.data.severity } : {}),
    };
    const [issues, total] = await Promise.all([
      prisma.issue.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: input.data.limit, skip: input.data.offset, include: { file: { select: { path: true } }, review: { select: { id: true, title: true, language: true, createdAt: true } } } }),
      prisma.issue.count({ where }),
    ]);
    response.json({ data: { issues, total, limit: input.data.limit, offset: input.data.offset } });
  } catch {
    response.status(503).json({ error: { code: "ISSUES_UNAVAILABLE", message: "Issues are temporarily unavailable." } });
  }
});

issuesRouter.patch("/:id/status", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  const input = z.object({ status: issueStatus }).safeParse(request.body);
  if (!id.success) {
    response.status(404).json({ error: { code: "ISSUE_NOT_FOUND", message: "Issue not found." } });
    return;
  }
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Choose a supported issue status." } });
    return;
  }
  try {
    const ownedIssue = await prisma.issue.findFirst({ where: { id: id.data, review: { userId: request.authUser!.id } }, select: { id: true } });
    if (!ownedIssue) {
      response.status(404).json({ error: { code: "ISSUE_NOT_FOUND", message: "Issue not found." } });
      return;
    }
    const issue = await prisma.issue.update({ where: { id: ownedIssue.id }, data: { status: input.data.status }, include: { file: { select: { path: true } }, review: { select: { id: true, title: true } } } });
    response.json({ data: { issue } });
  } catch {
    response.status(503).json({ error: { code: "ISSUE_UPDATE_UNAVAILABLE", message: "Issue status could not be updated." } });
  }
});
