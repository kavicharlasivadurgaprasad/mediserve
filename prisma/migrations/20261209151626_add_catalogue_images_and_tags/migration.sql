-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Medicine" ADD COLUMN     "collectionTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "MedicineImage" (
    "id" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "altText" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicineImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MedicineImage_medicineId_sortOrder_idx" ON "MedicineImage"("medicineId", "sortOrder");

-- CreateIndex
CREATE INDEX "Category_isActive_sortOrder_idx" ON "Category"("isActive", "sortOrder");

-- CreateIndex
CREATE INDEX "Medicine_isActive_categoryId_idx" ON "Medicine"("isActive", "categoryId");

-- CreateIndex
CREATE INDEX "Medicine_pricePaise_idx" ON "Medicine"("pricePaise");

-- AddForeignKey
ALTER TABLE "MedicineImage" ADD CONSTRAINT "MedicineImage_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
