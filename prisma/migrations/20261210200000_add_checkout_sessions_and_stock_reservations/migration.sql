-- CreateEnum
CREATE TYPE "CheckoutStatus" AS ENUM ('ACTIVE', 'READY_FOR_PAYMENT', 'CANCELLED', 'EXPIRED', 'COMPLETED');

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

-- AlterTable
ALTER TABLE "InventoryBatch"
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "isQuarantined" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isRecalled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Order"
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "checkoutSessionId" TEXT,
  ADD COLUMN "expiredAt" TIMESTAMP(3),
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "prescriptionIds" JSONB,
  ADD COLUMN "stockReservationId" TEXT,
  ADD COLUMN "taxPaise" INTEGER NOT NULL DEFAULT 0,
  ALTER COLUMN "deliveryPinHash" DROP NOT NULL;

-- AlterTable
ALTER TABLE "OrderItem"
  ADD COLUMN "requiresPrescriptionSnapshot" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CheckoutSession" (
    "id" TEXT NOT NULL,
    "checkoutNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "CheckoutStatus" NOT NULL DEFAULT 'READY_FOR_PAYMENT',
    "addressId" TEXT,
    "addressSnapshot" JSONB NOT NULL,
    "requiresPrescription" BOOLEAN NOT NULL DEFAULT false,
    "prescriptionIds" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "subtotalPaise" INTEGER NOT NULL,
    "deliveryFeePaise" INTEGER NOT NULL,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "taxPaise" INTEGER NOT NULL DEFAULT 0,
    "totalPaise" INTEGER NOT NULL,
    "failureReason" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockReservation" (
    "id" TEXT NOT NULL,
    "checkoutSessionId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "committedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockReservationItem" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPricePaise" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockReservationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionAllocation" (
    "id" TEXT NOT NULL,
    "approvalId" TEXT NOT NULL,
    "checkoutSessionId" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrescriptionAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutSession_checkoutNumber_key" ON "CheckoutSession"("checkoutNumber");
CREATE INDEX "CheckoutSession_customerId_createdAt_idx" ON "CheckoutSession"("customerId", "createdAt");
CREATE INDEX "CheckoutSession_status_expiresAt_idx" ON "CheckoutSession"("status", "expiresAt");
CREATE UNIQUE INDEX "CheckoutSession_customerId_idempotencyKey_key" ON "CheckoutSession"("customerId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_checkoutSessionId_key" ON "StockReservation"("checkoutSessionId");
CREATE INDEX "StockReservation_status_expiresAt_idx" ON "StockReservation"("status", "expiresAt");
CREATE INDEX "StockReservation_customerId_status_idx" ON "StockReservation"("customerId", "status");

-- CreateIndex
CREATE INDEX "StockReservationItem_batchId_idx" ON "StockReservationItem"("batchId");
CREATE INDEX "StockReservationItem_medicineId_idx" ON "StockReservationItem"("medicineId");
CREATE UNIQUE INDEX "StockReservationItem_reservationId_batchId_key" ON "StockReservationItem"("reservationId", "batchId");

-- CreateIndex
CREATE INDEX "PrescriptionAllocation_approvalId_status_idx" ON "PrescriptionAllocation"("approvalId", "status");
CREATE INDEX "PrescriptionAllocation_status_expiresAt_idx" ON "PrescriptionAllocation"("status", "expiresAt");
CREATE UNIQUE INDEX "PrescriptionAllocation_checkoutSessionId_approvalId_key" ON "PrescriptionAllocation"("checkoutSessionId", "approvalId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_checkoutSessionId_key" ON "Order"("checkoutSessionId");
CREATE INDEX "Order_stockReservationId_idx" ON "Order"("stockReservationId");

-- AddForeignKey
ALTER TABLE "CheckoutSession" ADD CONSTRAINT "CheckoutSession_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CheckoutSession" ADD CONSTRAINT "CheckoutSession_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "Address"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_checkoutSessionId_fkey" FOREIGN KEY ("checkoutSessionId") REFERENCES "CheckoutSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockReservationItem" ADD CONSTRAINT "StockReservationItem_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "StockReservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockReservationItem" ADD CONSTRAINT "StockReservationItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "InventoryBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockReservationItem" ADD CONSTRAINT "StockReservationItem_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PrescriptionAllocation" ADD CONSTRAINT "PrescriptionAllocation_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "PrescriptionMedicineApproval"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PrescriptionAllocation" ADD CONSTRAINT "PrescriptionAllocation_checkoutSessionId_fkey" FOREIGN KEY ("checkoutSessionId") REFERENCES "CheckoutSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PrescriptionAllocation" ADD CONSTRAINT "PrescriptionAllocation_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PrescriptionAllocation" ADD CONSTRAINT "PrescriptionAllocation_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PrescriptionAllocation" ADD CONSTRAINT "PrescriptionAllocation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_checkoutSessionId_fkey" FOREIGN KEY ("checkoutSessionId") REFERENCES "CheckoutSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_stockReservationId_fkey" FOREIGN KEY ("stockReservationId") REFERENCES "StockReservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Domain Integrity CHECK Constraints
ALTER TABLE "CheckoutSession"
  ADD CONSTRAINT "CheckoutSession_amounts_non_negative_chk"
  CHECK (
    "subtotalPaise" >= 0
    AND "deliveryFeePaise" >= 0
    AND "discountPaise" >= 0
    AND "taxPaise" >= 0
    AND "totalPaise" >= 0
    AND "totalPaise" = "subtotalPaise" + "deliveryFeePaise" + "taxPaise" - "discountPaise"
  );

ALTER TABLE "StockReservationItem"
  ADD CONSTRAINT "StockReservationItem_positive_chk"
  CHECK ("quantity" > 0 AND "unitPricePaise" > 0);

ALTER TABLE "PrescriptionAllocation"
  ADD CONSTRAINT "PrescriptionAllocation_quantity_positive_chk"
  CHECK ("quantity" > 0);

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_amounts_non_negative_chk"
  CHECK (
    "subtotalPaise" >= 0
    AND "deliveryFeePaise" >= 0
    AND "discountPaise" >= 0
    AND "taxPaise" >= 0
    AND "totalPaise" >= 0
  );

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_positive_chk"
  CHECK ("quantity" > 0 AND "unitPricePaise" > 0 AND "lineTotalPaise" = "quantity" * "unitPricePaise");
