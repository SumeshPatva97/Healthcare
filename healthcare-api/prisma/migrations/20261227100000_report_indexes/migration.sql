-- Reports read these tables by date.

-- CreateIndex
CREATE INDEX `orders_created_at_idx` ON `orders`(`created_at`);

-- CreateIndex
CREATE INDEX `refunds_completed_at_idx` ON `refunds`(`completed_at`);

-- CreateIndex
CREATE INDEX `refunds_created_at_idx` ON `refunds`(`created_at`);

-- CreateIndex
CREATE INDEX `leads_created_at_idx` ON `leads`(`created_at`);

-- CreateIndex
CREATE INDEX `leads_converted_at_idx` ON `leads`(`converted_at`);
