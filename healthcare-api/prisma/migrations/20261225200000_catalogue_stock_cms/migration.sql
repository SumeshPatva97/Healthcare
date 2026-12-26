-- AlterTable
ALTER TABLE `organisations` ADD COLUMN `price_list_id` BIGINT UNSIGNED NULL;

-- CreateTable
CREATE TABLE `brands` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `slug` VARCHAR(140) NOT NULL,
    `ownership` ENUM('OWNED', 'THIRD_PARTY') NOT NULL,
    `archived_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `brands_public_id_key`(`public_id`),
    UNIQUE INDEX `brands_name_key`(`name`),
    UNIQUE INDEX `brands_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `parent_id` BIGINT UNSIGNED NULL,
    `name` VARCHAR(120) NOT NULL,
    `slug` VARCHAR(140) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `min_shelf_percent` TINYINT UNSIGNED NULL,
    `min_shelf_days` SMALLINT UNSIGNED NULL,
    `archived_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `categories_public_id_key`(`public_id`),
    UNIQUE INDEX `categories_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `slug` VARCHAR(220) NOT NULL,
    `brand_id` BIGINT UNSIGNED NOT NULL,
    `brand_name` VARCHAR(120) NOT NULL,
    `class_id` BIGINT UNSIGNED NOT NULL,
    `tax_class_id` BIGINT UNSIGNED NULL,
    `status` ENUM('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `summary` VARCHAR(300) NULL,
    `description` TEXT NULL,
    `search_keywords` VARCHAR(500) NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 1,
    `published_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `products_public_id_key`(`public_id`),
    UNIQUE INDEX `products_slug_key`(`slug`),
    INDEX `products_status_name_idx`(`status`, `name`),
    FULLTEXT INDEX `products_name_brand_name_search_keywords_idx`(`name`, `brand_name`, `search_keywords`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_categories` (
    `product_id` BIGINT UNSIGNED NOT NULL,
    `category_id` BIGINT UNSIGNED NOT NULL,

    INDEX `product_categories_category_id_idx`(`category_id`),
    PRIMARY KEY (`product_id`, `category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_variants` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `product_id` BIGINT UNSIGNED NOT NULL,
    `sku` VARCHAR(60) NOT NULL,
    `barcode` VARCHAR(20) NULL,
    `name` VARCHAR(120) NOT NULL,
    `net_quantity` VARCHAR(60) NOT NULL,
    `weight_grams` INTEGER UNSIGNED NOT NULL,
    `mrp_paise` INTEGER UNSIGNED NOT NULL,
    `wholesale_min_quantity` INTEGER UNSIGNED NOT NULL DEFAULT 1,
    `wholesale_multiple` INTEGER UNSIGNED NOT NULL DEFAULT 1,
    `low_stock_level` INTEGER UNSIGNED NOT NULL DEFAULT 10,
    `position` INTEGER NOT NULL DEFAULT 0,
    `archived_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `product_variants_public_id_key`(`public_id`),
    UNIQUE INDEX `product_variants_sku_key`(`sku`),
    UNIQUE INDEX `product_variants_barcode_key`(`barcode`),
    INDEX `product_variants_product_id_position_idx`(`product_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attributes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `attributes_public_id_key`(`public_id`),
    UNIQUE INDEX `attributes_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attribute_values` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `attribute_id` BIGINT UNSIGNED NOT NULL,
    `value` VARCHAR(80) NOT NULL,

    UNIQUE INDEX `attribute_values_public_id_key`(`public_id`),
    UNIQUE INDEX `attribute_values_attribute_id_value_key`(`attribute_id`, `value`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `variant_attribute_values` (
    `variant_id` BIGINT UNSIGNED NOT NULL,
    `value_id` BIGINT UNSIGNED NOT NULL,

    PRIMARY KEY (`variant_id`, `value_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_media` (
    `product_id` BIGINT UNSIGNED NOT NULL,
    `asset_id` BIGINT UNSIGNED NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`product_id`, `asset_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_jobs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `file_name` VARCHAR(150) NOT NULL,
    `status` ENUM('READY', 'APPLIED', 'CANCELLED') NOT NULL DEFAULT 'READY',
    `rows` JSON NOT NULL,
    `row_count` INTEGER UNSIGNED NOT NULL,
    `error_count` INTEGER UNSIGNED NOT NULL,
    `created_by_id` BIGINT UNSIGNED NOT NULL,
    `applied_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `import_jobs_public_id_key`(`public_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `regulatory_classes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(40) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `herbal` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `regulatory_classes_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `class_requirements` (
    `class_id` BIGINT UNSIGNED NOT NULL,
    `kind` ENUM('FIELD', 'DOCUMENT') NOT NULL,
    `key` VARCHAR(40) NOT NULL,

    PRIMARY KEY (`class_id`, `kind`, `key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_compliance` (
    `product_id` BIGINT UNSIGNED NOT NULL,
    `usage` TEXT NULL,
    `warnings` TEXT NULL,
    `allergens` VARCHAR(500) NULL,
    `storage` VARCHAR(500) NULL,
    `best_before` VARCHAR(200) NULL,
    `serving_size` VARCHAR(60) NULL,
    `licence_number` VARCHAR(60) NULL,
    `manufacturer_name` VARCHAR(200) NULL,
    `manufacturer_address` VARCHAR(500) NULL,
    `marketer_name` VARCHAR(200) NULL,
    `marketer_address` VARCHAR(500) NULL,
    `country_of_origin` CHAR(2) NULL,
    `contains_schedule_e1` BOOLEAN NULL,

    INDEX `product_compliance_country_of_origin_idx`(`country_of_origin`),
    PRIMARY KEY (`product_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_nutrients` (
    `product_id` BIGINT UNSIGNED NOT NULL,
    `position` INTEGER NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `per_100` VARCHAR(30) NULL,
    `per_serving` VARCHAR(30) NULL,

    PRIMARY KEY (`product_id`, `position`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_ingredients` (
    `product_id` BIGINT UNSIGNED NOT NULL,
    `position` INTEGER NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `quantity` VARCHAR(40) NULL,

    PRIMARY KEY (`product_id`, `position`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_documents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `product_id` BIGINT UNSIGNED NOT NULL,
    `kind` ENUM('FSSAI_LICENCE', 'AYUSH_LICENCE', 'LAB_REPORT', 'LABEL_ARTWORK', 'IMPORT_LICENCE', 'OTHER') NOT NULL,
    `file_name` VARCHAR(150) NOT NULL,
    `mime_type` VARCHAR(50) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `storage_key` VARCHAR(100) NOT NULL,
    `expires_on` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_documents_public_id_key`(`public_id`),
    UNIQUE INDEX `product_documents_storage_key_key`(`storage_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_approvals` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `product_id` BIGINT UNSIGNED NOT NULL,
    `staff_id` BIGINT UNSIGNED NOT NULL,
    `decision` ENUM('SUBMITTED', 'APPROVED', 'RETURNED', 'ARCHIVED', 'RESTORED') NOT NULL,
    `note` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `price_lists` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `kind` ENUM('RETAIL', 'WHOLESALE') NOT NULL,
    `default_for` ENUM('RETAIL', 'WHOLESALE') NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `price_lists_public_id_key`(`public_id`),
    UNIQUE INDEX `price_lists_name_key`(`name`),
    UNIQUE INDEX `price_lists_default_for_key`(`default_for`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `price_list_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `price_list_id` BIGINT UNSIGNED NOT NULL,
    `variant_id` BIGINT UNSIGNED NOT NULL,
    `min_quantity` INTEGER UNSIGNED NOT NULL,
    `price_paise` INTEGER UNSIGNED NOT NULL,

    INDEX `price_list_items_variant_id_idx`(`variant_id`),
    UNIQUE INDEX `price_list_items_price_list_id_variant_id_min_quantity_key`(`price_list_id`, `variant_id`, `min_quantity`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `discounts` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `kind` ENUM('PERCENT', 'AMOUNT') NOT NULL,
    `value` INTEGER UNSIGNED NOT NULL,
    `audience` ENUM('ALL', 'RETAIL', 'BUSINESS') NOT NULL,
    `brand_id` BIGINT UNSIGNED NULL,
    `category_id` BIGINT UNSIGNED NULL,
    `product_id` BIGINT UNSIGNED NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `discounts_public_id_key`(`public_id`),
    INDEX `discounts_starts_at_ends_at_idx`(`starts_at`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `coupons` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `kind` ENUM('PERCENT', 'AMOUNT') NOT NULL,
    `value` INTEGER UNSIGNED NOT NULL,
    `audience` ENUM('ALL', 'RETAIL', 'BUSINESS') NOT NULL,
    `min_order_paise` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `max_discount_paise` INTEGER UNSIGNED NULL,
    `usage_limit` INTEGER UNSIGNED NULL,
    `per_customer_limit` INTEGER UNSIGNED NULL,
    `used_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `coupons_public_id_key`(`public_id`),
    UNIQUE INDEX `coupons_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `coupon_redemptions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `coupon_id` BIGINT UNSIGNED NOT NULL,
    `customer_key` VARCHAR(64) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `coupon_redemptions_coupon_id_customer_key_idx`(`coupon_id`, `customer_key`),
    UNIQUE INDEX `coupon_redemptions_coupon_id_reference_key`(`coupon_id`, `reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tax_classes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `hsn_code` VARCHAR(8) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `tax_classes_public_id_key`(`public_id`),
    UNIQUE INDEX `tax_classes_hsn_code_key`(`hsn_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tax_rates` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tax_class_id` BIGINT UNSIGNED NOT NULL,
    `rate_basis_points` INTEGER UNSIGNED NOT NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `tax_rates_tax_class_id_starts_on_key`(`tax_class_id`, `starts_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `warehouses` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(120) NOT NULL,

    UNIQUE INDEX `warehouses_public_id_key`(`public_id`),
    UNIQUE INDEX `warehouses_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `batches` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `variant_id` BIGINT UNSIGNED NOT NULL,
    `batch_number` VARCHAR(60) NOT NULL,
    `manufactured_on` DATE NOT NULL,
    `expires_on` DATE NOT NULL,
    `sell_until` DATE NOT NULL,
    `mrp_paise` INTEGER UNSIGNED NOT NULL,
    `status` ENUM('ACTIVE', 'BLOCKED', 'RECALLED') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `batches_public_id_key`(`public_id`),
    INDEX `batches_variant_id_status_expires_on_idx`(`variant_id`, `status`, `expires_on`),
    INDEX `batches_expires_on_idx`(`expires_on`),
    UNIQUE INDEX `batches_variant_id_batch_number_key`(`variant_id`, `batch_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_levels` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `batch_id` BIGINT UNSIGNED NOT NULL,
    `warehouse_id` BIGINT UNSIGNED NOT NULL,
    `on_hand` INTEGER NOT NULL DEFAULT 0,
    `reserved` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `stock_levels_batch_id_warehouse_id_key`(`batch_id`, `warehouse_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_movements` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `level_id` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('RECEIPT', 'SALE', 'RETURN', 'ADJUSTMENT', 'DAMAGE') NOT NULL,
    `quantity` INTEGER NOT NULL,
    `reason` VARCHAR(500) NULL,
    `reference` VARCHAR(60) NULL,
    `staff_id` BIGINT UNSIGNED NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `stock_movements_public_id_key`(`public_id`),
    INDEX `stock_movements_level_id_id_idx`(`level_id`, `id`),
    INDEX `stock_movements_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_reservations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `reference` VARCHAR(40) NOT NULL,
    `level_id` BIGINT UNSIGNED NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `status` ENUM('ACTIVE', 'CONFIRMED', 'RELEASED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `stock_reservations_status_expires_at_idx`(`status`, `expires_at`),
    UNIQUE INDEX `stock_reservations_reference_level_id_key`(`reference`, `level_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recalls` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `batch_id` BIGINT UNSIGNED NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `staff_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `recalls_public_id_key`(`public_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `media_assets` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `storage_key` VARCHAR(200) NOT NULL,
    `url` VARCHAR(500) NOT NULL,
    `file_name` VARCHAR(150) NOT NULL,
    `mime_type` VARCHAR(50) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `width` INTEGER UNSIGNED NOT NULL,
    `height` INTEGER UNSIGNED NOT NULL,
    `alt` VARCHAR(300) NOT NULL,
    `archived_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `media_assets_public_id_key`(`public_id`),
    UNIQUE INDEX `media_assets_storage_key_key`(`storage_key`),
    INDEX `media_assets_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pages` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `kind` ENUM('HOME', 'PAGE', 'POLICY', 'ARTICLE') NOT NULL,
    `slug` VARCHAR(160) NOT NULL,
    `published_version_id` BIGINT UNSIGNED NULL,
    `published_at` DATETIME(3) NULL,
    `scheduled_version_id` BIGINT UNSIGNED NULL,
    `scheduled_at` DATETIME(3) NULL,
    `archived_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pages_public_id_key`(`public_id`),
    UNIQUE INDEX `pages_slug_key`(`slug`),
    UNIQUE INDEX `pages_published_version_id_key`(`published_version_id`),
    UNIQUE INDEX `pages_scheduled_version_id_key`(`scheduled_version_id`),
    INDEX `pages_kind_published_at_idx`(`kind`, `published_at`),
    INDEX `pages_scheduled_at_idx`(`scheduled_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `page_versions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `page_id` BIGINT UNSIGNED NOT NULL,
    `number` INTEGER UNSIGNED NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `excerpt` VARCHAR(400) NULL,
    `seo_title` VARCHAR(70) NULL,
    `seo_description` VARCHAR(170) NULL,
    `cover_id` BIGINT UNSIGNED NULL,
    `blocks` JSON NOT NULL,
    `staff_id` BIGINT UNSIGNED NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `page_versions_page_id_number_key`(`page_id`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `menu_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `place` ENUM('HEADER', 'FOOTER') NOT NULL,
    `parent_id` BIGINT UNSIGNED NULL,
    `label` VARCHAR(80) NOT NULL,
    `href` VARCHAR(300) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `menu_items_public_id_key`(`public_id`),
    INDEX `menu_items_place_position_idx`(`place`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `banners` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `text` VARCHAR(300) NULL,
    `link_label` VARCHAR(60) NULL,
    `href` VARCHAR(300) NULL,
    `asset_id` BIGINT UNSIGNED NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `published` BOOLEAN NOT NULL DEFAULT false,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `banners_public_id_key`(`public_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `popups` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `text` VARCHAR(500) NOT NULL,
    `link_label` VARCHAR(60) NULL,
    `href` VARCHAR(300) NULL,
    `published` BOOLEAN NOT NULL DEFAULT false,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `popups_public_id_key`(`public_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faqs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `topic` VARCHAR(80) NOT NULL,
    `question` VARCHAR(300) NOT NULL,
    `answer` TEXT NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `published` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `faqs_public_id_key`(`public_id`),
    INDEX `faqs_published_topic_position_idx`(`published`, `topic`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `redirects` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `from_path` VARCHAR(300) NOT NULL,
    `to_path` VARCHAR(300) NOT NULL,
    `permanent` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `redirects_public_id_key`(`public_id`),
    UNIQUE INDEX `redirects_from_path_key`(`from_path`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `newsletter_subscribers` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(254) NOT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'UNSUBSCRIBED') NOT NULL DEFAULT 'PENDING',
    `consent_version` VARCHAR(40) NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `newsletter_subscribers_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_runs` (
    `name` VARCHAR(60) NOT NULL,
    `started_at` DATETIME(3) NOT NULL,
    `finished_at` DATETIME(3) NULL,
    `result` JSON NULL,

    PRIMARY KEY (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `organisations` ADD CONSTRAINT `organisations_price_list_id_fkey` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_brand_id_fkey` FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `regulatory_classes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_tax_class_id_fkey` FOREIGN KEY (`tax_class_id`) REFERENCES `tax_classes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_categories` ADD CONSTRAINT `product_categories_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_categories` ADD CONSTRAINT `product_categories_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attribute_values` ADD CONSTRAINT `attribute_values_attribute_id_fkey` FOREIGN KEY (`attribute_id`) REFERENCES `attributes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variant_attribute_values` ADD CONSTRAINT `variant_attribute_values_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variant_attribute_values` ADD CONSTRAINT `variant_attribute_values_value_id_fkey` FOREIGN KEY (`value_id`) REFERENCES `attribute_values`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_media` ADD CONSTRAINT `product_media_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_media` ADD CONSTRAINT `product_media_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_jobs` ADD CONSTRAINT `import_jobs_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `class_requirements` ADD CONSTRAINT `class_requirements_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `regulatory_classes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_compliance` ADD CONSTRAINT `product_compliance_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_nutrients` ADD CONSTRAINT `product_nutrients_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_ingredients` ADD CONSTRAINT `product_ingredients_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_documents` ADD CONSTRAINT `product_documents_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_approvals` ADD CONSTRAINT `product_approvals_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_approvals` ADD CONSTRAINT `product_approvals_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_list_items` ADD CONSTRAINT `price_list_items_price_list_id_fkey` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_list_items` ADD CONSTRAINT `price_list_items_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `coupon_redemptions` ADD CONSTRAINT `coupon_redemptions_coupon_id_fkey` FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_rates` ADD CONSTRAINT `tax_rates_tax_class_id_fkey` FOREIGN KEY (`tax_class_id`) REFERENCES `tax_classes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `batches` ADD CONSTRAINT `batches_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_levels` ADD CONSTRAINT `stock_levels_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_levels` ADD CONSTRAINT `stock_levels_warehouse_id_fkey` FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_level_id_fkey` FOREIGN KEY (`level_id`) REFERENCES `stock_levels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_reservations` ADD CONSTRAINT `stock_reservations_level_id_fkey` FOREIGN KEY (`level_id`) REFERENCES `stock_levels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recalls` ADD CONSTRAINT `recalls_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recalls` ADD CONSTRAINT `recalls_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pages` ADD CONSTRAINT `pages_published_version_id_fkey` FOREIGN KEY (`published_version_id`) REFERENCES `page_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pages` ADD CONSTRAINT `pages_scheduled_version_id_fkey` FOREIGN KEY (`scheduled_version_id`) REFERENCES `page_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_versions` ADD CONSTRAINT `page_versions_page_id_fkey` FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_versions` ADD CONSTRAINT `page_versions_cover_id_fkey` FOREIGN KEY (`cover_id`) REFERENCES `media_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_versions` ADD CONSTRAINT `page_versions_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `menu_items` ADD CONSTRAINT `menu_items_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `menu_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `banners` ADD CONSTRAINT `banners_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.
ALTER TABLE `categories`
  ADD CONSTRAINT `categories_min_shelf_percent_check` CHECK (`min_shelf_percent` IS NULL OR `min_shelf_percent` <= 90);
ALTER TABLE `product_variants`
  ADD CONSTRAINT `product_variants_amounts_check` CHECK (`mrp_paise` > 0 AND `wholesale_min_quantity` > 0 AND `wholesale_multiple` > 0);
ALTER TABLE `price_list_items`
  ADD CONSTRAINT `price_list_items_amounts_check` CHECK (`min_quantity` > 0 AND `price_paise` > 0);
ALTER TABLE `discounts`
  ADD CONSTRAINT `discounts_value_check` CHECK (`value` > 0 AND (`kind` <> 'PERCENT' OR `value` <= 9000)),
  ADD CONSTRAINT `discounts_target_check` CHECK ((`brand_id` IS NOT NULL) + (`category_id` IS NOT NULL) + (`product_id` IS NOT NULL) <= 1),
  ADD CONSTRAINT `discounts_dates_check` CHECK (`ends_at` IS NULL OR `ends_at` > `starts_at`);
ALTER TABLE `coupons`
  ADD CONSTRAINT `coupons_value_check` CHECK (`value` > 0 AND (`kind` <> 'PERCENT' OR `value` <= 9000)),
  ADD CONSTRAINT `coupons_usage_check` CHECK (`usage_limit` IS NULL OR `used_count` <= `usage_limit`),
  ADD CONSTRAINT `coupons_dates_check` CHECK (`ends_at` IS NULL OR `ends_at` > `starts_at`);
ALTER TABLE `tax_rates`
  ADD CONSTRAINT `tax_rates_rate_check` CHECK (`rate_basis_points` <= 10000),
  ADD CONSTRAINT `tax_rates_dates_check` CHECK (`ends_on` IS NULL OR `ends_on` >= `starts_on`);
ALTER TABLE `batches`
  ADD CONSTRAINT `batches_dates_check` CHECK (`expires_on` > `manufactured_on`),
  ADD CONSTRAINT `batches_mrp_check` CHECK (`mrp_paise` > 0);
ALTER TABLE `stock_levels`
  ADD CONSTRAINT `stock_levels_amounts_check` CHECK (`on_hand` >= 0 AND `reserved` >= 0 AND `reserved` <= `on_hand`);
ALTER TABLE `stock_movements`
  ADD CONSTRAINT `stock_movements_quantity_check` CHECK (`quantity` <> 0);
ALTER TABLE `stock_reservations`
  ADD CONSTRAINT `stock_reservations_quantity_check` CHECK (`quantity` > 0);

-- Starting data.
INSERT INTO `warehouses` (`public_id`, `code`, `name`) VALUES (UUID(), 'MAIN', 'Main warehouse');

INSERT INTO `price_lists` (`public_id`, `name`, `kind`, `default_for`, `updated_at`) VALUES
  (UUID(), 'Retail', 'RETAIL', 'RETAIL', CURRENT_TIMESTAMP(3)),
  (UUID(), 'Wholesale', 'WHOLESALE', 'WHOLESALE', CURRENT_TIMESTAMP(3));

INSERT INTO `settings` (`key`, `value`, `updated_at`) VALUES
  ('stock', '{"minShelfPercent":30,"minShelfDays":60,"nearExpiryDays":120,"reservationMinutes":15}', CURRENT_TIMESTAMP(3)),
  ('business', '{"dispatchState":null}', CURRENT_TIMESTAMP(3));

INSERT INTO `regulatory_classes` (`key`, `name`, `herbal`) VALUES
  ('food', 'Food', false),
  ('supplement', 'Supplement', false),
  ('ayurvedic', 'Ayurvedic', true),
  ('wellness', 'General wellness', false);

-- A starting point for the adviser to correct (R-003).
INSERT INTO `class_requirements` (`class_id`, `kind`, `key`)
SELECT c.id, 'FIELD', r.field FROM `regulatory_classes` c JOIN (
  SELECT 'food' AS class, 'allergens' AS field UNION ALL SELECT 'food', 'storage' UNION ALL SELECT 'food', 'bestBefore'
  UNION ALL SELECT 'food', 'licenceNumber' UNION ALL SELECT 'food', 'ingredients' UNION ALL SELECT 'food', 'nutrients'
  UNION ALL SELECT 'supplement', 'usage' UNION ALL SELECT 'supplement', 'warnings' UNION ALL SELECT 'supplement', 'allergens'
  UNION ALL SELECT 'supplement', 'storage' UNION ALL SELECT 'supplement', 'bestBefore' UNION ALL SELECT 'supplement', 'servingSize'
  UNION ALL SELECT 'supplement', 'licenceNumber' UNION ALL SELECT 'supplement', 'ingredients' UNION ALL SELECT 'supplement', 'nutrients'
  UNION ALL SELECT 'ayurvedic', 'usage' UNION ALL SELECT 'ayurvedic', 'warnings' UNION ALL SELECT 'ayurvedic', 'storage'
  UNION ALL SELECT 'ayurvedic', 'bestBefore' UNION ALL SELECT 'ayurvedic', 'licenceNumber' UNION ALL SELECT 'ayurvedic', 'ingredients'
  UNION ALL SELECT 'wellness', 'usage' UNION ALL SELECT 'wellness', 'warnings'
) r ON r.class = c.`key`;
INSERT INTO `class_requirements` (`class_id`, `kind`, `key`)
SELECT c.id, 'DOCUMENT', r.document FROM `regulatory_classes` c JOIN (
  SELECT 'food' AS class, 'FSSAI_LICENCE' AS document UNION ALL SELECT 'food', 'LABEL_ARTWORK'
  UNION ALL SELECT 'supplement', 'FSSAI_LICENCE' UNION ALL SELECT 'supplement', 'LAB_REPORT' UNION ALL SELECT 'supplement', 'LABEL_ARTWORK'
  UNION ALL SELECT 'ayurvedic', 'AYUSH_LICENCE' UNION ALL SELECT 'ayurvedic', 'LABEL_ARTWORK'
  UNION ALL SELECT 'wellness', 'LABEL_ARTWORK'
) r ON r.class = c.`key`;

-- Unpublished starter pages. The text is for the owner and adviser to write.
INSERT INTO `pages` (`public_id`, `kind`, `slug`, `updated_at`) VALUES
  (UUID(), 'HOME', 'home', CURRENT_TIMESTAMP(3)),
  (UUID(), 'PAGE', 'about-us', CURRENT_TIMESTAMP(3)),
  (UUID(), 'PAGE', 'contact-us', CURRENT_TIMESTAMP(3)),
  (UUID(), 'POLICY', 'terms', CURRENT_TIMESTAMP(3)),
  (UUID(), 'POLICY', 'privacy-policy', CURRENT_TIMESTAMP(3)),
  (UUID(), 'POLICY', 'shipping-policy', CURRENT_TIMESTAMP(3)),
  (UUID(), 'POLICY', 'returns-policy', CURRENT_TIMESTAMP(3));
INSERT INTO `page_versions` (`page_id`, `number`, `title`, `blocks`)
SELECT p.id, 1, t.title, JSON_ARRAY() FROM `pages` p JOIN (
  SELECT 'home' AS slug, 'Home' AS title UNION ALL SELECT 'about-us', 'About us' UNION ALL SELECT 'contact-us', 'Contact us'
  UNION ALL SELECT 'terms', 'Terms and conditions' UNION ALL SELECT 'privacy-policy', 'Privacy policy'
  UNION ALL SELECT 'shipping-policy', 'Shipping policy' UNION ALL SELECT 'returns-policy', 'Returns and refunds policy'
) t ON t.slug = p.slug;
