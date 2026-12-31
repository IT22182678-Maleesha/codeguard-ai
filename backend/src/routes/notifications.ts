import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/require-auth.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/", async (request, response) => {
  try {
    const userId = request.authUser!.id;
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30 }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    response.json({ data: { notifications, unreadCount } });
  } catch {
    response.status(503).json({ error: { code: "NOTIFICATIONS_UNAVAILABLE", message: "Notifications are temporarily unavailable." } });
  }
});

notificationsRouter.patch("/:id/read", async (request, response) => {
  const id = z.cuid().safeParse(request.params.id);
  if (!id.success) {
    response.status(404).json({ error: { code: "NOTIFICATION_NOT_FOUND", message: "Notification not found." } });
    return;
  }
  const result = await prisma.notification.updateMany({ where: { id: id.data, userId: request.authUser!.id, readAt: null }, data: { readAt: new Date() } });
  if (result.count === 0) {
    const exists = await prisma.notification.findFirst({ where: { id: id.data, userId: request.authUser!.id }, select: { id: true } });
    if (!exists) {
      response.status(404).json({ error: { code: "NOTIFICATION_NOT_FOUND", message: "Notification not found." } });
      return;
    }
  }
  response.status(204).end();
});

notificationsRouter.post("/read-all", async (request, response) => {
  await prisma.notification.updateMany({ where: { userId: request.authUser!.id, readAt: null }, data: { readAt: new Date() } });
  response.status(204).end();
});
