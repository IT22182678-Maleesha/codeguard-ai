import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";

export const workspacesRouter = Router();
workspacesRouter.use(requireAuth);

const workspaceName = z.string().trim().min(2).max(80);

workspacesRouter.get("/", async (request, response) => {
  try {
    const workspaces = await prisma.workspace.findMany({
      where: { OR: [{ ownerId: request.authUser!.id }, { members: { some: { userId: request.authUser!.id } } }] },
      orderBy: { updatedAt: "desc" },
      include: { owner: { select: { id: true, displayName: true } }, _count: { select: { members: true, repos: true } } },
    });
    response.json({ data: { workspaces } });
  } catch {
    response.status(503).json({ error: { code: "WORKSPACES_UNAVAILABLE", message: "Workspaces are temporarily unavailable." } });
  }
});

workspacesRouter.post("/", async (request, response) => {
  const input = z.object({ name: workspaceName }).safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Workspace name must be between 2 and 80 characters." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.create({
      data: { name: input.data.name, ownerId: request.authUser!.id, members: { create: { userId: request.authUser!.id, role: "OWNER" } } },
      include: { owner: { select: { id: true, displayName: true } }, members: { select: { userId: true, role: true, joinedAt: true } }, _count: { select: { repos: true } } },
    });
    response.status(201).json({ data: { workspace } });
  } catch {
    response.status(503).json({ error: { code: "WORKSPACE_CREATE_UNAVAILABLE", message: "Workspace could not be created." } });
  }
});

workspacesRouter.get("/:id", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.findFirst({
      where: { id: id.data, OR: [{ ownerId: request.authUser!.id }, { members: { some: { userId: request.authUser!.id } } }] },
      include: {
        owner: { select: { id: true, displayName: true } },
        members: { orderBy: { joinedAt: "asc" }, select: { userId: true, role: true, joinedAt: true, user: { select: { displayName: true } } } },
        repos: { orderBy: { fullName: "asc" }, select: { id: true, fullName: true, private: true, defaultBranch: true } },
      },
    });
    if (!workspace) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    response.json({ data: { workspace } });
  } catch {
    response.status(503).json({ error: { code: "WORKSPACE_UNAVAILABLE", message: "Workspace is temporarily unavailable." } });
  }
});

workspacesRouter.patch("/:id", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  const input = z.object({ name: workspaceName }).safeParse(request.body);
  if (!id.success) {
    response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
    return;
  }
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Workspace name must be between 2 and 80 characters." } });
    return;
  }
  try {
    const manageable = await prisma.workspace.findFirst({
      where: { id: id.data, OR: [{ ownerId: request.authUser!.id }, { members: { some: { userId: request.authUser!.id, role: { in: ["OWNER", "MAINTAINER"] } } } }] },
      select: { id: true },
    });
    if (!manageable) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    const workspace = await prisma.workspace.update({ where: { id: manageable.id }, data: { name: input.data.name }, select: { id: true, name: true, ownerId: true, updatedAt: true } });
    response.json({ data: { workspace } });
  } catch {
    response.status(503).json({ error: { code: "WORKSPACE_UPDATE_UNAVAILABLE", message: "Workspace could not be updated." } });
  }
});
