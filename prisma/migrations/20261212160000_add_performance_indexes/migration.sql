-- CreateIndex
CREATE INDEX "InventoryBatch_isActive_isQuarantined_isRecalled_expiryDate_idx" ON "InventoryBatch"("isActive", "isQuarantined", "isRecalled", "expiryDate");

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Delivery_partnerId_deliveredAt_idx" ON "Delivery"("partnerId", "deliveredAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorRole_createdAt_idx" ON "AuditLog"("actorRole", "createdAt");
