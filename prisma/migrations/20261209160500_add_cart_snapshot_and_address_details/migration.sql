-- AlterTable
ALTER TABLE "Address"
ADD COLUMN "landmark" TEXT,
ADD COLUMN "country" TEXT NOT NULL DEFAULT 'India';

-- AlterTable
ALTER TABLE "CartItem"
ADD COLUMN "unitPricePaiseAtAdd" INTEGER NOT NULL DEFAULT 0;

-- Backfill unitPricePaiseAtAdd from current Medicine price if any existing CartItem rows exist
UPDATE "CartItem" AS ci
SET "unitPricePaiseAtAdd" = m."pricePaise"
FROM "Medicine" AS m
WHERE ci."medicineId" = m."id" AND ci."unitPricePaiseAtAdd" = 0;

-- CreateIndex
CREATE INDEX "Address_userId_isDefault_idx" ON "Address"("userId", "isDefault");

-- CreateIndex
CREATE UNIQUE INDEX "Address_one_default_per_user_idx" ON "Address"("userId") WHERE "isDefault" = true;

-- CreateIndex
CREATE INDEX "WishlistItem_userId_createdAt_idx" ON "WishlistItem"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CartItem_cartId_idx" ON "CartItem"("cartId");

-- CreateIndex
CREATE INDEX "CartItem_medicineId_idx" ON "CartItem"("medicineId");

-- Domain Integrity CHECK Constraint
ALTER TABLE "CartItem"
  ADD CONSTRAINT "CartItem_unit_price_non_negative_chk" CHECK ("unitPricePaiseAtAdd" >= 0);
