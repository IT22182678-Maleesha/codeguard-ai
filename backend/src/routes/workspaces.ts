import { Router } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";
import { emailService } from "../services/email.js";
import { hashToken } from "../security/tokens.js";
import { MemberRole } from "../generated/prisma/client.js";

export const workspacesRouter = Router();
workspacesRouter.use(requireAuth);

const workspaceName = z.string().trim().min(2).max(80);
const invitationRole = z.enum(["MEMBER", "VIEWER"]);
const editableMemberRole = z.enum(["MAINTAINER", "MEMBER", "VIEWER"]);

function managerWhere(workspaceId: string, userId: string) {
  return { id: workspaceId, OR: [{ ownerId: userId }, { members: { some: { userId, role: { in: [MemberRole.OWNER, MemberRole.MAINTAINER] } } } }] };
}

workspacesRouter.post("/invitations/accept", async (request, response) => {
  const input = z.object({ token: z.string().min(32).max(100) }).safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invitation token is invalid." } });
    return;
  }
  try {
    const invitation = await prisma.workspaceInvitation.findUnique({ where: { tokenHash: hashToken(input.data.token) } });
    if (!invitation || invitation.expiresAt <= new Date()) {
      response.status(404).json({ error: { code: "INVITATION_NOT_FOUND", message: "Invitation is invalid or expired." } });
      return;
    }
    if (invitation.email !== request.authUser!.email.toLowerCase()) {
      response.status(403).json({ error: { code: "INVITATION_EMAIL_MISMATCH", message: "Sign in with the email address that received this invitation." } });
      return;
    }
    if (invitation.acceptedAt) {
      response.status(409).json({ error: { code: "INVITATION_ALREADY_USED", message: "This invitation has already been accepted." } });
      return;
    }
    if (await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId: request.authUser!.id } }, select: { userId: true } })) {
      response.status(409).json({ error: { code: "ALREADY_A_MEMBER", message: "You already belong to this workspace." } });
      return;
    }
    const acceptedAt = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const claimed = await tx.workspaceInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: acceptedAt } }, data: { acceptedAt } });
      if (claimed.count !== 1) return null;
      await tx.workspaceMember.create({ data: { workspaceId: invitation.workspaceId, userId: request.authUser!.id, role: invitation.role } });
      return { workspaceId: invitation.workspaceId, role: invitation.role };
    });
    if (!result) {
      response.status(409).json({ error: { code: "INVITATION_ALREADY_USED", message: "This invitation is no longer available." } });
      return;
    }
    response.status(201).json({ data: { membership: result } });
  } catch {
    response.status(503).json({ error: { code: "INVITATION_ACCEPT_UNAVAILABLE", message: "Invitation could not be accepted." } });
  }
});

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

workspacesRouter.get("/:id/invitations", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.findFirst({ where: managerWhere(id.data, request.authUser!.id), select: { id: true } });
    if (!workspace) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    const invitations = await prisma.workspaceInvitation.findMany({ where: { workspaceId: id.data, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, email: true, role: true, expiresAt: true, createdAt: true } });
    response.json({ data: { invitations } });
  } catch {
    response.status(503).json({ error: { code: "INVITATIONS_UNAVAILABLE", message: "Invitations are temporarily unavailable." } });
  }
});

workspacesRouter.post("/:id/invitations", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  const input = z.object({ email: z.email().max(254).transform((value) => value.trim().toLowerCase()), role: invitationRole.default("MEMBER") }).safeParse(request.body);
  if (!id.success) {
    response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
    return;
  }
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter a valid email and supported workspace role." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.findFirst({ where: managerWhere(id.data, request.authUser!.id), select: { id: true } });
    if (!workspace) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    const invitedUser = await prisma.user.findUnique({ where: { email: input.data.email }, select: { id: true } });
    if (invitedUser && await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: id.data, userId: invitedUser.id } }, select: { userId: true } })) {
      response.status(409).json({ error: { code: "ALREADY_A_MEMBER", message: "This account already belongs to the workspace." } });
      return;
    }
    await prisma.workspaceInvitation.deleteMany({ where: { workspaceId: id.data, email: input.data.email, acceptedAt: null } });
    const token = randomBytes(32).toString("base64url");
    const invitation = await prisma.workspaceInvitation.create({ data: { workspaceId: id.data, email: input.data.email, tokenHash: hashToken(token), role: input.data.role, createdById: request.authUser!.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } });
    const inviteUrl = `${env.FRONTEND_URL}/workspaces/accept?token=${encodeURIComponent(token)}`;
    let delivered: boolean;
    try {
      delivered = await emailService.sendWorkspaceInvitation(invitation.email, inviteUrl);
    } catch {
      await prisma.workspaceInvitation.delete({ where: { id: invitation.id } });
      response.status(503).json({ error: { code: "INVITATION_EMAIL_FAILED", message: "Invitation email could not be delivered." } });
      return;
    }
    response.setHeader("cache-control", "no-store");
    response.status(201).json({ data: { invitation: { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt }, delivery: delivered ? "sent" : "manual", ...(!delivered ? { inviteUrl } : {}) } });
  } catch {
    response.status(503).json({ error: { code: "INVITATION_CREATE_UNAVAILABLE", message: "Invitation could not be created." } });
  }
});

workspacesRouter.delete("/:workspaceId/invitations/:invitationId", async (request, response) => {
  const workspaceId = z.cuid().safeParse(request.params.workspaceId);
  const invitationId = z.cuid().safeParse(request.params.invitationId);
  if (!workspaceId.success || !invitationId.success) {
    response.status(404).json({ error: { code: "INVITATION_NOT_FOUND", message: "Invitation not found." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.findFirst({ where: managerWhere(workspaceId.data, request.authUser!.id), select: { id: true } });
    if (!workspace) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    const deleted = await prisma.workspaceInvitation.deleteMany({ where: { id: invitationId.data, workspaceId: workspace.id, acceptedAt: null } });
    if (deleted.count === 0) {
      response.status(404).json({ error: { code: "INVITATION_NOT_FOUND", message: "Invitation not found." } });
      return;
    }
    response.status(204).end();
  } catch {
    response.status(503).json({ error: { code: "INVITATION_REVOKE_UNAVAILABLE", message: "Invitation could not be revoked." } });
  }
});

workspacesRouter.patch("/:workspaceId/members/:userId", async (request, response) => {
  const workspaceId = z.cuid().safeParse(request.params.workspaceId);
  const userId = z.cuid().safeParse(request.params.userId);
  const input = z.object({ role: editableMemberRole }).safeParse(request.body);
  if (!workspaceId.success || !userId.success) {
    response.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "Workspace member not found." } });
    return;
  }
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Choose a supported workspace role." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.findFirst({ where: managerWhere(workspaceId.data, request.authUser!.id), select: { id: true, ownerId: true } });
    if (!workspace) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    if (userId.data === workspace.ownerId) {
      response.status(409).json({ error: { code: "OWNER_ROLE_LOCKED", message: "The workspace owner role cannot be changed." } });
      return;
    }
    if (input.data.role === "MAINTAINER" && request.authUser!.id !== workspace.ownerId) {
      response.status(403).json({ error: { code: "ROLE_GRANT_FORBIDDEN", message: "Only the workspace owner can grant maintainer access." } });
      return;
    }
    const member = await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: userId.data } }, select: { userId: true } });
    if (!member) {
      response.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "Workspace member not found." } });
      return;
    }
    const updated = await prisma.workspaceMember.update({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: member.userId } }, data: { role: input.data.role }, select: { workspaceId: true, userId: true, role: true, joinedAt: true } });
    response.json({ data: { member: updated } });
  } catch {
    response.status(503).json({ error: { code: "MEMBER_UPDATE_UNAVAILABLE", message: "Workspace member role could not be updated." } });
  }
});

workspacesRouter.delete("/:workspaceId/members/:userId", async (request, response) => {
  const workspaceId = z.cuid().safeParse(request.params.workspaceId);
  const userId = z.cuid().safeParse(request.params.userId);
  if (!workspaceId.success || !userId.success) {
    response.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "Workspace member not found." } });
    return;
  }
  try {
    const workspace = await prisma.workspace.findFirst({ where: managerWhere(workspaceId.data, request.authUser!.id), select: { id: true, ownerId: true } });
    if (!workspace) {
      response.status(404).json({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } });
      return;
    }
    if (userId.data === workspace.ownerId) {
      response.status(409).json({ error: { code: "OWNER_CANNOT_BE_REMOVED", message: "The workspace owner cannot be removed." } });
      return;
    }
    const member = await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: userId.data } }, select: { role: true } });
    if (!member) {
      response.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "Workspace member not found." } });
      return;
    }
    if (request.authUser!.id !== workspace.ownerId && member.role !== MemberRole.MEMBER && member.role !== MemberRole.VIEWER) {
      response.status(403).json({ error: { code: "MEMBER_REMOVE_FORBIDDEN", message: "Maintainers cannot remove the owner or another maintainer." } });
      return;
    }
    await prisma.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: userId.data } } });
    response.status(204).end();
  } catch {
    response.status(503).json({ error: { code: "MEMBER_REMOVE_UNAVAILABLE", message: "Workspace member could not be removed." } });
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
