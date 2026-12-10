-- CreateEnum
CREATE TYPE "DocumentScanStatus" AS ENUM ('PENDING_QUARANTINE_SCAN', 'VERIFIED_SIGNATURE', 'QUARANTINED');

-- AlterEnum (Prescription has 0 rows in baseline; convert enum safely before adding tables)
BEGIN;
CREATE TYPE "PrescriptionStatus_new" AS ENUM ('PENDING_REVIEW', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'RESUBMISSION_REQUIRED', 'EXPIRED');
ALTER TABLE "public"."Prescription" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Prescription" ALTER COLUMN "status" TYPE "PrescriptionStatus_new" USING (
  CASE WHEN "status"::text = 'PENDING' THEN 'PENDING_REVIEW' ELSE "status"::text END::"PrescriptionStatus_new"
);
ALTER TYPE "PrescriptionStatus" RENAME TO "PrescriptionStatus_old";
ALTER TYPE "PrescriptionStatus_new" RENAME TO "PrescriptionStatus";
DROP TYPE "public"."PrescriptionStatus_old";
ALTER TABLE "Prescription" ALTER COLUMN "status" SET DEFAULT 'PENDING_REVIEW';
COMMIT;

-- AlterTable
ALTER TABLE "Prescription" DROP COLUMN "fileSha256",
DROP COLUMN "fileSizeBytes",
DROP COLUMN "mimeType",
DROP COLUMN "originalFilename",
DROP COLUMN "storageKey",
ADD COLUMN     "assignedAt" TIMESTAMP(3),
ADD COLUMN     "assignedPharmacistId" TEXT,
ADD COLUMN     "customerNotes" TEXT,
ADD COLUMN     "referenceCode" TEXT NOT NULL,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "status" SET DEFAULT 'PENDING_REVIEW';

-- CreateTable
CREATE TABLE "PrescriptionDocument" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "storageBucket" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "scanStatus" "DocumentScanStatus" NOT NULL DEFAULT 'PENDING_QUARANTINE_SCAN',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrescriptionDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionReview" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "fromStatus" "PrescriptionStatus" NOT NULL,
    "toStatus" "PrescriptionStatus" NOT NULL,
    "feedback" TEXT,
    "internalNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrescriptionReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionMedicineApproval" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "approvedQuantity" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrescriptionMedicineApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrescriptionDocument_storageKey_key" ON "PrescriptionDocument"("storageKey");

-- CreateIndex
CREATE INDEX "PrescriptionDocument_prescriptionId_version_idx" ON "PrescriptionDocument"("prescriptionId", "version");

-- CreateIndex
CREATE INDEX "PrescriptionDocument_prescriptionId_isActive_idx" ON "PrescriptionDocument"("prescriptionId", "isActive");

-- CreateIndex
CREATE INDEX "PrescriptionReview_prescriptionId_createdAt_idx" ON "PrescriptionReview"("prescriptionId", "createdAt");

-- CreateIndex
CREATE INDEX "PrescriptionReview_reviewerId_createdAt_idx" ON "PrescriptionReview"("reviewerId", "createdAt");

-- CreateIndex
CREATE INDEX "PrescriptionMedicineApproval_medicineId_idx" ON "PrescriptionMedicineApproval"("medicineId");

-- CreateIndex
CREATE UNIQUE INDEX "PrescriptionMedicineApproval_prescriptionId_medicineId_key" ON "PrescriptionMedicineApproval"("prescriptionId", "medicineId");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_referenceCode_key" ON "Prescription"("referenceCode");

-- CreateIndex
CREATE INDEX "Prescription_assignedPharmacistId_status_idx" ON "Prescription"("assignedPharmacistId", "status");

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_assignedPharmacistId_fkey" FOREIGN KEY ("assignedPharmacistId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionDocument" ADD CONSTRAINT "PrescriptionDocument_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionDocument" ADD CONSTRAINT "PrescriptionDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionReview" ADD CONSTRAINT "PrescriptionReview_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionReview" ADD CONSTRAINT "PrescriptionReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionMedicineApproval" ADD CONSTRAINT "PrescriptionMedicineApproval_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionMedicineApproval" ADD CONSTRAINT "PrescriptionMedicineApproval_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Check constraints
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_version_chk" CHECK ("version" >= 1);
ALTER TABLE "PrescriptionDocument" ADD CONSTRAINT "PrescriptionDocument_fileSizeBytes_chk" CHECK ("fileSizeBytes" > 0);
ALTER TABLE "PrescriptionDocument" ADD CONSTRAINT "PrescriptionDocument_version_chk" CHECK ("version" >= 1);
ALTER TABLE "PrescriptionMedicineApproval" ADD CONSTRAINT "PrescriptionMedicineApproval_approvedQuantity_chk" CHECK ("approvedQuantity" > 0);
