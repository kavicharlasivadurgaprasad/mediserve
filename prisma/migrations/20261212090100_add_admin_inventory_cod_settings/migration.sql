-- CreateTable
CREATE TABLE IF NOT EXISTS "InventoryMovement" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "medicineId" TEXT NOT NULL,
  "movementType" "InventoryMovementType" NOT NULL,
  "previousQuantity" INTEGER NOT NULL,
  "quantityChange" INTEGER NOT NULL,
  "resultingQuantity" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "referenceType" TEXT,
  "referenceId" TEXT,
  "actorId" TEXT,
  "actorRole" "UserRole",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryMovement_non_negative_chk" CHECK ("previousQuantity" >= 0 AND "resultingQuantity" >= 0)
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CodSettlement" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "status" "CodSettlementStatus" NOT NULL DEFAULT 'SETTLED',
  "expectedAmountPaise" INTEGER NOT NULL,
  "collectedAmountPaise" INTEGER NOT NULL,
  "settledAmountPaise" INTEGER NOT NULL,
  "settlementReference" TEXT NOT NULL,
  "notes" TEXT,
  "settledById" TEXT NOT NULL,
  "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CodSettlement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CodSettlement_amounts_chk" CHECK ("expectedAmountPaise" >= 0 AND "collectedAmountPaise" >= 0 AND "settledAmountPaise" >= 0)
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PlatformSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "deliveryFeePaise" INTEGER NOT NULL DEFAULT 4900,
  "freeDeliveryThresholdPaise" INTEGER NOT NULL DEFAULT 49900,
  "reservationMinutes" INTEGER NOT NULL DEFAULT 15,
  "fefoMinShelfLifeDays" INTEGER NOT NULL DEFAULT 7,
  "lowStockThreshold" INTEGER NOT NULL DEFAULT 15,
  "nearExpiryDaysPrimary" INTEGER NOT NULL DEFAULT 30,
  "nearExpiryDaysSecondary" INTEGER NOT NULL DEFAULT 60,
  "nearExpiryDaysTertiary" INTEGER NOT NULL DEFAULT 90,
  "allowCustomerPreDispatchCancel" BOOLEAN NOT NULL DEFAULT true,
  "codEnabled" BOOLEAN NOT NULL DEFAULT true,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlatformSettings_bounds_chk" CHECK (
    "deliveryFeePaise" >= 0
    AND "freeDeliveryThresholdPaise" >= 0
    AND "reservationMinutes" >= 1
    AND "fefoMinShelfLifeDays" >= 0
    AND "lowStockThreshold" >= 1
    AND "nearExpiryDaysPrimary" >= 1
    AND "nearExpiryDaysSecondary" >= "nearExpiryDaysPrimary"
    AND "nearExpiryDaysTertiary" >= "nearExpiryDaysSecondary"
  )
);

INSERT INTO "PlatformSettings" ("id") VALUES ('default') ON CONFLICT ("id") DO NOTHING;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InventoryMovement_batchId_createdAt_idx" ON "InventoryMovement"("batchId", "createdAt");
CREATE INDEX IF NOT EXISTS "InventoryMovement_medicineId_createdAt_idx" ON "InventoryMovement"("medicineId", "createdAt");
CREATE INDEX IF NOT EXISTS "InventoryMovement_movementType_createdAt_idx" ON "InventoryMovement"("movementType", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "CodSettlement_orderId_key" ON "CodSettlement"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "CodSettlement_paymentId_key" ON "CodSettlement"("paymentId");
CREATE UNIQUE INDEX IF NOT EXISTS "CodSettlement_settlementReference_key" ON "CodSettlement"("settlementReference");
CREATE INDEX IF NOT EXISTS "CodSettlement_status_settledAt_idx" ON "CodSettlement"("status", "settledAt");
CREATE INDEX IF NOT EXISTS "CodSettlement_settledById_settledAt_idx" ON "CodSettlement"("settledById", "settledAt");

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "InventoryBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CodSettlement" ADD CONSTRAINT "CodSettlement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CodSettlement" ADD CONSTRAINT "CodSettlement_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CodSettlement" ADD CONSTRAINT "CodSettlement_settledById_fkey" FOREIGN KEY ("settledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
