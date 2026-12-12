-- CreateEnum
CREATE TYPE "DeliveryPartnerAvailability" AS ENUM ('AVAILABLE', 'BUSY', 'OFFLINE');

-- AlterEnum
ALTER TYPE "DeliveryStatus" ADD VALUE IF NOT EXISTS 'RETURN_PENDING';
