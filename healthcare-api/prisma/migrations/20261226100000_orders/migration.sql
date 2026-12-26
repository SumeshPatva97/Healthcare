-- CreateTable
CREATE TABLE `carts` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `token_hash` CHAR(64) NULL,
    `customer_id` BIGINT UNSIGNED NULL,
    `coupon_code` VARCHAR(40) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `carts_token_hash_key`(`token_hash`),
    UNIQUE INDEX `carts_customer_id_key`(`customer_id`),
    INDEX `carts_updated_at_idx`(`updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cart_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `cart_id` BIGINT UNSIGNED NOT NULL,
    `variant_id` BIGINT UNSIGNED NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `cart_items_cart_id_variant_id_key`(`cart_id`, `variant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `organisation_id` BIGINT UNSIGNED NOT NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `assigned_staff_id` BIGINT UNSIGNED NULL,
    `status` ENUM('REQUESTED', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED') NOT NULL DEFAULT 'REQUESTED',
    `address` JSON NOT NULL,
    `buyer_note` VARCHAR(1000) NULL,
    `staff_note` VARCHAR(1000) NULL,
    `shipping_paise` INTEGER UNSIGNED NULL,
    `valid_until` DATE NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `quotes_public_id_key`(`public_id`),
    UNIQUE INDEX `quotes_number_key`(`number`),
    INDEX `quotes_status_created_at_idx`(`status`, `created_at`),
    INDEX `quotes_assigned_staff_id_status_idx`(`assigned_staff_id`, `status`),
    INDEX `quotes_organisation_id_created_at_idx`(`organisation_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quote_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `quote_id` BIGINT UNSIGNED NOT NULL,
    `variant_id` BIGINT UNSIGNED NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `list_price_paise` INTEGER UNSIGNED NOT NULL,
    `unit_price_paise` INTEGER UNSIGNED NOT NULL,

    UNIQUE INDEX `quote_items_quote_id_variant_id_key`(`quote_id`, `variant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `orders` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `customer_id` BIGINT UNSIGNED NULL,
    `organisation_id` BIGINT UNSIGNED NULL,
    `quote_id` BIGINT UNSIGNED NULL,
    `assigned_staff_id` BIGINT UNSIGNED NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'DISPATCHED', 'DELIVERED', 'UNDELIVERED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    `payment_method` ENUM('ONLINE', 'COD', 'BANK_TRANSFER') NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `phone` VARCHAR(16) NOT NULL,
    `gstin` CHAR(15) NULL,
    `business_name` VARCHAR(200) NULL,
    `place_of_supply` CHAR(2) NOT NULL,
    `tax_included` BOOLEAN NOT NULL,
    `subtotal_paise` INTEGER UNSIGNED NOT NULL,
    `coupon_code` VARCHAR(40) NULL,
    `coupon_paise` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `shipping_paise` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `shipping_tax_rate` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `tax_paise` INTEGER UNSIGNED NOT NULL,
    `total_paise` INTEGER UNSIGNED NOT NULL,
    `buyer_note` VARCHAR(500) NULL,
    `reservation_ref` VARCHAR(40) NOT NULL,
    `reserved_until` DATETIME(3) NULL,
    `code_hash` CHAR(64) NULL,
    `code_expires_at` DATETIME(3) NULL,
    `code_attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `attention` VARCHAR(300) NULL,
    `cancel_reason` VARCHAR(500) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `dispatched_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `orders_public_id_key`(`public_id`),
    UNIQUE INDEX `orders_number_key`(`number`),
    UNIQUE INDEX `orders_quote_id_key`(`quote_id`),
    UNIQUE INDEX `orders_reservation_ref_key`(`reservation_ref`),
    INDEX `orders_status_created_at_idx`(`status`, `created_at`),
    INDEX `orders_customer_id_created_at_idx`(`customer_id`, `created_at`),
    INDEX `orders_organisation_id_created_at_idx`(`organisation_id`, `created_at`),
    INDEX `orders_assigned_staff_id_status_idx`(`assigned_staff_id`, `status`),
    INDEX `orders_status_reserved_until_idx`(`status`, `reserved_until`),
    INDEX `orders_email_idx`(`email`),
    INDEX `orders_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `variant_id` BIGINT UNSIGNED NOT NULL,
    `product_name` VARCHAR(200) NOT NULL,
    `variant_name` VARCHAR(120) NOT NULL,
    `sku` VARCHAR(60) NOT NULL,
    `hsn_code` VARCHAR(8) NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `weight_grams` INTEGER UNSIGNED NOT NULL,
    `mrp_paise` INTEGER UNSIGNED NOT NULL,
    `unit_price_paise` INTEGER UNSIGNED NOT NULL,
    `coupon_paise` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `tax_rate` INTEGER UNSIGNED NOT NULL,
    `taxable_paise` INTEGER UNSIGNED NOT NULL,
    `tax_paise` INTEGER UNSIGNED NOT NULL,
    `total_paise` INTEGER UNSIGNED NOT NULL,

    UNIQUE INDEX `order_items_public_id_key`(`public_id`),
    INDEX `order_items_variant_id_idx`(`variant_id`),
    UNIQUE INDEX `order_items_order_id_variant_id_key`(`order_id`, `variant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_addresses` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `kind` ENUM('SHIPPING', 'BILLING') NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(16) NOT NULL,
    `line1` VARCHAR(200) NOT NULL,
    `line2` VARCHAR(200) NULL,
    `city` VARCHAR(100) NOT NULL,
    `state_code` CHAR(2) NOT NULL,
    `pincode` CHAR(6) NOT NULL,

    UNIQUE INDEX `order_addresses_order_id_kind_key`(`order_id`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_item_batches` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `order_item_id` BIGINT UNSIGNED NOT NULL,
    `level_id` BIGINT UNSIGNED NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,

    INDEX `order_item_batches_level_id_idx`(`level_id`),
    UNIQUE INDEX `order_item_batches_order_item_id_level_id_key`(`order_item_id`, `level_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_status_history` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'DISPATCHED', 'DELIVERED', 'UNDELIVERED', 'CANCELLED', 'EXPIRED') NOT NULL,
    `note` VARCHAR(500) NULL,
    `actor_type` ENUM('STAFF', 'CUSTOMER', 'ANONYMOUS', 'SYSTEM') NOT NULL,
    `staff_id` BIGINT UNSIGNED NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `order_status_history_order_id_id_idx`(`order_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_notes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `staff_id` BIGINT UNSIGNED NOT NULL,
    `body` VARCHAR(2000) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `order_notes_public_id_key`(`public_id`),
    INDEX `order_notes_order_id_id_idx`(`order_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `method` ENUM('ONLINE', 'COD', 'BANK_TRANSFER') NOT NULL,
    `status` ENUM('PENDING', 'PAID') NOT NULL DEFAULT 'PENDING',
    `amount_paise` INTEGER UNSIGNED NOT NULL,
    `refunded_paise` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `provider` VARCHAR(30) NULL,
    `provider_order_id` VARCHAR(100) NULL,
    `provider_payment_id` VARCHAR(100) NULL,
    `paid_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payments_public_id_key`(`public_id`),
    UNIQUE INDEX `payments_order_id_key`(`order_id`),
    UNIQUE INDEX `payments_provider_order_id_key`(`provider_order_id`),
    UNIQUE INDEX `payments_provider_payment_id_key`(`provider_payment_id`),
    INDEX `payments_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_events` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `provider` VARCHAR(30) NOT NULL,
    `event_id` VARCHAR(100) NOT NULL,
    `type` VARCHAR(60) NOT NULL,
    `payment_id` BIGINT UNSIGNED NULL,
    `outcome` VARCHAR(200) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_events_provider_event_id_key`(`provider`, `event_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_transfers` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `confirmed_reference` VARCHAR(40) NULL,
    `amount_paise` INTEGER UNSIGNED NOT NULL,
    `status` ENUM('SUBMITTED', 'CONFIRMED', 'REJECTED') NOT NULL DEFAULT 'SUBMITTED',
    `note` VARCHAR(500) NULL,
    `decided_by_id` BIGINT UNSIGNED NULL,
    `decided_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bank_transfers_public_id_key`(`public_id`),
    UNIQUE INDEX `bank_transfers_confirmed_reference_key`(`confirmed_reference`),
    INDEX `bank_transfers_status_created_at_idx`(`status`, `created_at`),
    INDEX `bank_transfers_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refunds` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `payment_id` BIGINT UNSIGNED NOT NULL,
    `return_request_id` BIGINT UNSIGNED NULL,
    `method` ENUM('ORIGINAL', 'MANUAL') NOT NULL,
    `status` ENUM('REQUESTED', 'APPROVED', 'COMPLETED', 'REJECTED') NOT NULL,
    `amount_paise` INTEGER UNSIGNED NOT NULL,
    `lines` JSON NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `destination_encrypted` TEXT NULL,
    `requested_by_id` BIGINT UNSIGNED NULL,
    `decided_by_id` BIGINT UNSIGNED NULL,
    `decision_note` VARCHAR(500) NULL,
    `provider_refund_id` VARCHAR(100) NULL,
    `reference` VARCHAR(60) NULL,
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `next_attempt_at` DATETIME(3) NULL,
    `last_error` VARCHAR(300) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `refunds_public_id_key`(`public_id`),
    UNIQUE INDEX `refunds_provider_refund_id_key`(`provider_refund_id`),
    INDEX `refunds_status_method_next_attempt_at_idx`(`status`, `method`, `next_attempt_at`),
    INDEX `refunds_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shipments` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `provider` VARCHAR(30) NOT NULL,
    `provider_shipment_id` VARCHAR(100) NULL,
    `courier_name` VARCHAR(100) NOT NULL,
    `tracking_number` VARCHAR(100) NOT NULL,
    `tracking_url` VARCHAR(300) NULL,
    `status` ENUM('BOOKED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED') NOT NULL DEFAULT 'BOOKED',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `shipments_public_id_key`(`public_id`),
    UNIQUE INDEX `shipments_provider_shipment_id_key`(`provider_shipment_id`),
    INDEX `shipments_order_id_idx`(`order_id`),
    INDEX `shipments_tracking_number_idx`(`tracking_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shipment_events` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `shipment_id` BIGINT UNSIGNED NOT NULL,
    `event_id` VARCHAR(100) NOT NULL,
    `status` ENUM('BOOKED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED') NOT NULL,
    `place` VARCHAR(120) NULL,
    `occurred_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `shipment_events_shipment_id_event_id_key`(`shipment_id`, `event_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `return_requests` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED') NOT NULL DEFAULT 'REQUESTED',
    `reason` ENUM('DAMAGED', 'WRONG_ITEM', 'DEFECTIVE', 'EXPIRED') NOT NULL,
    `details` VARCHAR(2000) NOT NULL,
    `destination_encrypted` TEXT NULL,
    `decision_note` VARCHAR(1000) NULL,
    `needs_pickup` BOOLEAN NULL,
    `decided_by_id` BIGINT UNSIGNED NULL,
    `decided_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `return_requests_public_id_key`(`public_id`),
    INDEX `return_requests_status_created_at_idx`(`status`, `created_at`),
    INDEX `return_requests_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `return_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `return_request_id` BIGINT UNSIGNED NOT NULL,
    `order_item_id` BIGINT UNSIGNED NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,

    INDEX `return_items_order_item_id_idx`(`order_item_id`),
    UNIQUE INDEX `return_items_return_request_id_order_item_id_key`(`return_request_id`, `order_item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `return_photos` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `return_request_id` BIGINT UNSIGNED NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `storage_key` VARCHAR(200) NOT NULL,
    `mime_type` VARCHAR(60) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `return_photos_public_id_key`(`public_id`),
    UNIQUE INDEX `return_photos_storage_key_key`(`storage_key`),
    INDEX `return_photos_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `return_inspections` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `return_item_id` BIGINT UNSIGNED NOT NULL,
    `level_id` BIGINT UNSIGNED NOT NULL,
    `sellable` INTEGER UNSIGNED NOT NULL,
    `discarded` INTEGER UNSIGNED NOT NULL,
    `note` VARCHAR(500) NULL,
    `staff_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_series` (
    `prefix` VARCHAR(12) NOT NULL,
    `next_number` INTEGER UNSIGNED NOT NULL DEFAULT 1,

    PRIMARY KEY (`prefix`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoices` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `number` VARCHAR(16) NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `issued_on` DATE NOT NULL,
    `seller` JSON NOT NULL,
    `buyer` JSON NOT NULL,
    `place_of_supply` CHAR(2) NOT NULL,
    `inter_state` BOOLEAN NOT NULL,
    `taxable_paise` INTEGER UNSIGNED NOT NULL,
    `cgst_paise` INTEGER UNSIGNED NOT NULL,
    `sgst_paise` INTEGER UNSIGNED NOT NULL,
    `igst_paise` INTEGER UNSIGNED NOT NULL,
    `total_paise` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `invoices_public_id_key`(`public_id`),
    UNIQUE INDEX `invoices_number_key`(`number`),
    UNIQUE INDEX `invoices_order_id_key`(`order_id`),
    INDEX `invoices_issued_on_idx`(`issued_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_lines` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `invoice_id` BIGINT UNSIGNED NOT NULL,
    `order_item_id` BIGINT UNSIGNED NULL,
    `description` VARCHAR(400) NOT NULL,
    `hsn_code` VARCHAR(8) NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `tax_rate` INTEGER UNSIGNED NOT NULL,
    `taxable_paise` INTEGER UNSIGNED NOT NULL,
    `cgst_paise` INTEGER UNSIGNED NOT NULL,
    `sgst_paise` INTEGER UNSIGNED NOT NULL,
    `igst_paise` INTEGER UNSIGNED NOT NULL,
    `total_paise` INTEGER UNSIGNED NOT NULL,

    INDEX `invoice_lines_invoice_id_idx`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `credit_notes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `number` VARCHAR(16) NOT NULL,
    `invoice_id` BIGINT UNSIGNED NOT NULL,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `refund_id` BIGINT UNSIGNED NULL,
    `issued_on` DATE NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `taxable_paise` INTEGER UNSIGNED NOT NULL,
    `cgst_paise` INTEGER UNSIGNED NOT NULL,
    `sgst_paise` INTEGER UNSIGNED NOT NULL,
    `igst_paise` INTEGER UNSIGNED NOT NULL,
    `total_paise` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `credit_notes_public_id_key`(`public_id`),
    UNIQUE INDEX `credit_notes_number_key`(`number`),
    UNIQUE INDEX `credit_notes_refund_id_key`(`refund_id`),
    INDEX `credit_notes_issued_on_idx`(`issued_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `credit_note_lines` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `credit_note_id` BIGINT UNSIGNED NOT NULL,
    `order_item_id` BIGINT UNSIGNED NULL,
    `description` VARCHAR(400) NOT NULL,
    `hsn_code` VARCHAR(8) NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `tax_rate` INTEGER UNSIGNED NOT NULL,
    `taxable_paise` INTEGER UNSIGNED NOT NULL,
    `cgst_paise` INTEGER UNSIGNED NOT NULL,
    `sgst_paise` INTEGER UNSIGNED NOT NULL,
    `igst_paise` INTEGER UNSIGNED NOT NULL,
    `total_paise` INTEGER UNSIGNED NOT NULL,

    INDEX `credit_note_lines_credit_note_id_idx`(`credit_note_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_templates` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(60) NOT NULL,
    `channel` ENUM('EMAIL', 'SMS') NOT NULL,
    `subject` VARCHAR(200) NULL,
    `body` TEXT NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `dlt_template_id` VARCHAR(40) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `notification_templates_key_channel_key`(`key`, `channel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_outbox` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `event_key` VARCHAR(120) NOT NULL,
    `channel` ENUM('EMAIL', 'SMS') NOT NULL,
    `recipient` VARCHAR(254) NOT NULL,
    `template` VARCHAR(60) NOT NULL,
    `data` JSON NOT NULL,
    `status` ENUM('PENDING', 'SENT', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_error` VARCHAR(300) NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `notification_outbox_public_id_key`(`public_id`),
    INDEX `notification_outbox_status_next_attempt_at_idx`(`status`, `next_attempt_at`),
    UNIQUE INDEX `notification_outbox_event_key_recipient_channel_key`(`event_key`, `recipient`, `channel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `idempotency_keys` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `caller` VARCHAR(64) NOT NULL,
    `operation` VARCHAR(40) NOT NULL,
    `key` CHAR(36) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `result_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idempotency_keys_created_at_idx`(`created_at`),
    UNIQUE INDEX `idempotency_keys_caller_operation_key_key`(`caller`, `operation`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `grievances` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `customer_id` BIGINT UNSIGNED NULL,
    `order_id` BIGINT UNSIGNED NULL,
    `assigned_staff_id` BIGINT UNSIGNED NULL,
    `category` ENUM('ORDER', 'PRODUCT', 'PAYMENT', 'DELIVERY', 'PRIVACY', 'OTHER') NOT NULL,
    `status` ENUM('OPEN', 'ACKNOWLEDGED', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `phone` VARCHAR(16) NULL,
    `subject` VARCHAR(200) NOT NULL,
    `acknowledge_by` DATETIME(3) NOT NULL,
    `resolve_by` DATETIME(3) NOT NULL,
    `acknowledged_at` DATETIME(3) NULL,
    `resolved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `grievances_public_id_key`(`public_id`),
    UNIQUE INDEX `grievances_number_key`(`number`),
    INDEX `grievances_status_resolve_by_idx`(`status`, `resolve_by`),
    INDEX `grievances_assigned_staff_id_status_idx`(`assigned_staff_id`, `status`),
    INDEX `grievances_customer_id_idx`(`customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `grievance_messages` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `grievance_id` BIGINT UNSIGNED NOT NULL,
    `staff_id` BIGINT UNSIGNED NULL,
    `internal` BOOLEAN NOT NULL DEFAULT false,
    `body` VARCHAR(3000) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `grievance_messages_grievance_id_id_idx`(`grievance_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `carts` ADD CONSTRAINT `carts_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_cart_id_fkey` FOREIGN KEY (`cart_id`) REFERENCES `carts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotes` ADD CONSTRAINT `quotes_organisation_id_fkey` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotes` ADD CONSTRAINT `quotes_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotes` ADD CONSTRAINT `quotes_assigned_staff_id_fkey` FOREIGN KEY (`assigned_staff_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quote_items` ADD CONSTRAINT `quote_items_quote_id_fkey` FOREIGN KEY (`quote_id`) REFERENCES `quotes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quote_items` ADD CONSTRAINT `quote_items_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_organisation_id_fkey` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_quote_id_fkey` FOREIGN KEY (`quote_id`) REFERENCES `quotes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_assigned_staff_id_fkey` FOREIGN KEY (`assigned_staff_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_addresses` ADD CONSTRAINT `order_addresses_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_item_batches` ADD CONSTRAINT `order_item_batches_order_item_id_fkey` FOREIGN KEY (`order_item_id`) REFERENCES `order_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_item_batches` ADD CONSTRAINT `order_item_batches_level_id_fkey` FOREIGN KEY (`level_id`) REFERENCES `stock_levels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_notes` ADD CONSTRAINT `order_notes_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_notes` ADD CONSTRAINT `order_notes_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_events` ADD CONSTRAINT `payment_events_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_transfers` ADD CONSTRAINT `bank_transfers_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_transfers` ADD CONSTRAINT `bank_transfers_decided_by_id_fkey` FOREIGN KEY (`decided_by_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_return_request_id_fkey` FOREIGN KEY (`return_request_id`) REFERENCES `return_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_decided_by_id_fkey` FOREIGN KEY (`decided_by_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shipments` ADD CONSTRAINT `shipments_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shipment_events` ADD CONSTRAINT `shipment_events_shipment_id_fkey` FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_requests` ADD CONSTRAINT `return_requests_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_requests` ADD CONSTRAINT `return_requests_decided_by_id_fkey` FOREIGN KEY (`decided_by_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_items` ADD CONSTRAINT `return_items_return_request_id_fkey` FOREIGN KEY (`return_request_id`) REFERENCES `return_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_items` ADD CONSTRAINT `return_items_order_item_id_fkey` FOREIGN KEY (`order_item_id`) REFERENCES `order_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_photos` ADD CONSTRAINT `return_photos_return_request_id_fkey` FOREIGN KEY (`return_request_id`) REFERENCES `return_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_inspections` ADD CONSTRAINT `return_inspections_return_item_id_fkey` FOREIGN KEY (`return_item_id`) REFERENCES `return_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_inspections` ADD CONSTRAINT `return_inspections_level_id_fkey` FOREIGN KEY (`level_id`) REFERENCES `stock_levels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_inspections` ADD CONSTRAINT `return_inspections_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `credit_notes` ADD CONSTRAINT `credit_notes_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `credit_notes` ADD CONSTRAINT `credit_notes_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `credit_notes` ADD CONSTRAINT `credit_notes_refund_id_fkey` FOREIGN KEY (`refund_id`) REFERENCES `refunds`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `credit_note_lines` ADD CONSTRAINT `credit_note_lines_credit_note_id_fkey` FOREIGN KEY (`credit_note_id`) REFERENCES `credit_notes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grievances` ADD CONSTRAINT `grievances_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grievances` ADD CONSTRAINT `grievances_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grievances` ADD CONSTRAINT `grievances_assigned_staff_id_fkey` FOREIGN KEY (`assigned_staff_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grievance_messages` ADD CONSTRAINT `grievance_messages_grievance_id_fkey` FOREIGN KEY (`grievance_id`) REFERENCES `grievances`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grievance_messages` ADD CONSTRAINT `grievance_messages_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE `stock_reservations` MODIFY `status` ENUM('ACTIVE', 'CONFIRMED', 'USED', 'RELEASED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE';

-- Rules the application also checks.
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_quantity_check` CHECK (`quantity` > 0);
ALTER TABLE `quote_items` ADD CONSTRAINT `quote_items_amounts_check` CHECK (`quantity` > 0 AND `unit_price_paise` > 0);
ALTER TABLE `orders`
  ADD CONSTRAINT `orders_amounts_check` CHECK (`total_paise` > 0 AND `coupon_paise` <= `subtotal_paise`);
ALTER TABLE `order_items`
  ADD CONSTRAINT `order_items_amounts_check` CHECK (`quantity` > 0 AND `unit_price_paise` > 0 AND `total_paise` = `taxable_paise` + `tax_paise`);
ALTER TABLE `order_item_batches` ADD CONSTRAINT `order_item_batches_quantity_check` CHECK (`quantity` > 0);
ALTER TABLE `payments`
  ADD CONSTRAINT `payments_amount_check` CHECK (`amount_paise` > 0),
  -- Nothing can be given back that was not received.
  ADD CONSTRAINT `payments_refunded_check` CHECK (`refunded_paise` <= IF(`status` = 'PAID', `amount_paise`, 0));
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_amount_check` CHECK (`amount_paise` > 0);
ALTER TABLE `return_items` ADD CONSTRAINT `return_items_quantity_check` CHECK (`quantity` > 0);
ALTER TABLE `return_inspections` ADD CONSTRAINT `return_inspections_quantity_check` CHECK (`sellable` + `discarded` > 0);
ALTER TABLE `invoices`
  ADD CONSTRAINT `invoices_amounts_check` CHECK (`total_paise` = `taxable_paise` + `cgst_paise` + `sgst_paise` + `igst_paise`),
  ADD CONSTRAINT `invoices_split_check` CHECK (`cgst_paise` = `sgst_paise` AND IF(`inter_state`, `cgst_paise` = 0, `igst_paise` = 0));
ALTER TABLE `credit_notes`
  ADD CONSTRAINT `credit_notes_amounts_check` CHECK (`total_paise` = `taxable_paise` + `cgst_paise` + `sgst_paise` + `igst_paise`);

-- Starting figures from the decision log. The refund limit and the quote limit are the owner's to confirm (Q-010a, D-023).
INSERT INTO `settings` (`key`, `value`, `updated_at`) VALUES
  ('checkout', '{"retailShippingPaise":6000,"freeShippingFromPaise":99900,"businessShippingBasePaise":10000,"businessShippingPerKgPaise":2000,"codEnabled":true,"codLimitPaise":200000,"quoteAbovePaise":5000000,"bankTransferDays":3,"returnDays":7,"refundApprovalPaise":200000}', CURRENT_TIMESTAMP(3));
-- Not JSON_MERGE_PATCH, which drops empty values.
UPDATE `settings` SET `value` = JSON_MERGE_PRESERVE('{"legalName":"","gstin":"","address":"","email":"","phone":"","fssaiLicence":"","bankAccountName":"","bankAccountNumber":"","bankIfsc":"","bankName":"","grievanceOfficer":""}', `value`)
  WHERE `key` = 'business';
