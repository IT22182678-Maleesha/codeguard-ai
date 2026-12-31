ALTER TABLE "Notification" ADD COLUMN "sourceId" TEXT;

CREATE UNIQUE INDEX "Notification_userId_kind_sourceId_key" ON "Notification"("userId", "kind", "sourceId");
