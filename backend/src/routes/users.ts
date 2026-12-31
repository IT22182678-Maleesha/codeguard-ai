import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get("/me", async (request, response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: request.authUser!.id },
      select: { id: true, email: true, displayName: true, platformRole: true, emailVerifiedAt: true, createdAt: true },
    });
    if (!user) {
      response.status(404).json({ error: { code: "USER_NOT_FOUND", message: "Account not found." } });
      return;
    }
    response.json({ data: { user } });
  } catch {
    response.status(503).json({ error: { code: "PROFILE_UNAVAILABLE", message: "Profile is temporarily unavailable." } });
  }
});

usersRouter.patch("/me", async (request, response) => {
  const input = z.object({ displayName: z.string().trim().min(2).max(80) }).safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Name must be between 2 and 80 characters." } });
    return;
  }
  try {
    const user = await prisma.user.update({ where: { id: request.authUser!.id }, data: input.data, select: { id: true, email: true, displayName: true, platformRole: true } });
    response.json({ data: { user } });
  } catch {
    response.status(503).json({ error: { code: "PROFILE_UNAVAILABLE", message: "Profile could not be updated." } });
  }
});
