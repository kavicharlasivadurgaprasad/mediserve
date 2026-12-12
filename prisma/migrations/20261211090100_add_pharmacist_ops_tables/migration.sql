-- AlterTable
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "preparationChecklist" JSONB,
  ADD COLUMN IF NOT EXISTS "fulfillmentBlockedReason" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "StaffNotification" (
  "id" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "audienceRole" "UserRole" NOT NULL DEFAULT 'PHARMACIST',
  "type" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "href" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StaffNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StaffNotificationRead" (
  "id" TEXT NOT NULL,
  "notificationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StaffNotificationRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StaffNotification_eventKey_key" ON "StaffNotification"("eventKey");
CREATE INDEX IF NOT EXISTS "StaffNotification_audienceRole_createdAt_idx" ON "StaffNotification"("audienceRole", "createdAt");
CREATE INDEX IF NOT EXISTS "StaffNotification_entityType_entityId_idx" ON "StaffNotification"("entityType", "entityId");

CREATE UNIQUE INDEX IF NOT EXISTS "StaffNotificationRead_notificationId_userId_key" ON "StaffNotificationRead"("notificationId", "userId");
CREATE INDEX IF NOT EXISTS "StaffNotificationRead_userId_readAt_idx" ON "StaffNotificationRead"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "StaffNotificationRead" ADD CONSTRAINT "StaffNotificationRead_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "StaffNotification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffNotificationRead" ADD CONSTRAINT "StaffNotificationRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
