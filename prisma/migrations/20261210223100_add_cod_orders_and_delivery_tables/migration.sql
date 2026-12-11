-- AlterTable
ALTER TABLE "Order"
  ADD COLUMN "cancellationReason" TEXT,
  ADD COLUMN "cancelledById" TEXT,
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "deliveredAt" TIMESTAMP(3),
  ADD COLUMN "dispatchedAt" TIMESTAMP(3),
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "inventoryDeductedAt" TIMESTAMP(3),
  ADD COLUMN "paymentMethod" "PaymentMethod";

-- AlterTable
ALTER TABLE "Payment"
  ADD COLUMN "collectedAmountPaise" INTEGER,
  ADD COLUMN "collectedAt" TIMESTAMP(3),
  ADD COLUMN "collectedById" TEXT,
  ADD COLUMN "collectionReference" TEXT,
  ADD COLUMN "method" "PaymentMethod" NOT NULL DEFAULT 'CASH_ON_DELIVERY',
  ADD COLUMN "reconciliationNotes" TEXT,
  ADD COLUMN "reconciliationStatus" TEXT NOT NULL DEFAULT 'NONE',
  ALTER COLUMN "provider" SET DEFAULT 'COD',
  ALTER COLUMN "razorpayOrderId" DROP NOT NULL,
  ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "partnerId" TEXT,
    "assignedById" TEXT,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING_ASSIGNMENT',
    "codAmountPaise" INTEGER NOT NULL,
    "codCollected" BOOLEAN NOT NULL DEFAULT false,
    "codCollectedAt" TIMESTAMP(3),
    "returnInspectionRequired" BOOLEAN NOT NULL DEFAULT false,
    "returnInspectionStatus" TEXT,
    "failureReason" TEXT,
    "deliveryNotes" TEXT,
    "assignedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "pickedUpAt" TIMESTAMP(3),
    "outForDeliveryAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryStatusHistory" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "fromStatus" "DeliveryStatus",
    "toStatus" "DeliveryStatus" NOT NULL,
    "changedById" TEXT NOT NULL,
    "actorRole" "UserRole" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_orderId_key" ON "Delivery"("orderId");
CREATE INDEX "Delivery_partnerId_status_idx" ON "Delivery"("partnerId", "status");
CREATE INDEX "Delivery_status_idx" ON "Delivery"("status");
CREATE INDEX "DeliveryStatusHistory_deliveryId_createdAt_idx" ON "DeliveryStatusHistory"("deliveryId", "createdAt");
CREATE UNIQUE INDEX "Order_customerId_idempotencyKey_key" ON "Order"("customerId", "idempotencyKey");
CREATE UNIQUE INDEX "Payment_collectionReference_key" ON "Payment"("collectionReference");
CREATE INDEX "Payment_method_status_idx" ON "Payment"("method", "status");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_collectedById_fkey" FOREIGN KEY ("collectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DeliveryStatusHistory" ADD CONSTRAINT "DeliveryStatusHistory_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Domain Integrity CHECK Constraints
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_positive_chk"
  CHECK ("amountPaise" > 0 AND ("collectedAmountPaise" IS NULL OR "collectedAmountPaise" >= 0));

ALTER TABLE "Delivery"
  ADD CONSTRAINT "Delivery_cod_amount_non_negative_chk"
  CHECK ("codAmountPaise" >= 0);
