-- AlterTable User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "deliveryAvailability" "DeliveryPartnerAvailability" NOT NULL DEFAULT 'AVAILABLE';

-- AlterTable Order
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "deliveryPinExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryPinConsumedAt" TIMESTAMP(3);

-- AlterTable Delivery
ALTER TABLE "Delivery"
  ADD COLUMN IF NOT EXISTS "declineReason" TEXT,
  ADD COLUMN IF NOT EXISTS "declinedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "handoverSubmittedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "handoverBatchRef" TEXT;
