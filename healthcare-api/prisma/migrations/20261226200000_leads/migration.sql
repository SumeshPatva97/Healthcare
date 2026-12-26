-- Leads take the place of the plain enquiries inbox.

-- CreateTable
CREATE TABLE `leads` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `source` ENUM('CONTACT_FORM', 'PRODUCT_FORM', 'FEEDBACK_FORM', 'BUSINESS_APPLICATION', 'NEWSLETTER', 'PHONE', 'WALK_IN', 'REFERRAL', 'EVENT', 'OTHER') NOT NULL,
    `status` ENUM('NEW', 'CONTACTED', 'INTERESTED', 'FOLLOW_UP', 'QUALIFIED', 'CONVERTED', 'LOST') NOT NULL DEFAULT 'NEW',
    `name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(254) NULL,
    `phone` VARCHAR(16) NULL,
    `company` VARCHAR(200) NULL,
    `product_id` BIGINT UNSIGNED NULL,
    `assigned_staff_id` BIGINT UNSIGNED NULL,
    `customer_id` BIGINT UNSIGNED NULL,
    `organisation_id` BIGINT UNSIGNED NULL,
    `lost_reason` VARCHAR(500) NULL,
    `waiting_since` DATETIME(3) NULL,
    `follow_up_at` DATETIME(3) NULL,
    `follow_up_note` VARCHAR(500) NULL,
    `follow_up_reminded_at` DATETIME(3) NULL,
    `converted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leads_public_id_key`(`public_id`),
    INDEX `leads_assigned_staff_id_status_created_at_idx`(`assigned_staff_id`, `status`, `created_at`),
    INDEX `leads_status_created_at_idx`(`status`, `created_at`),
    INDEX `leads_waiting_since_idx`(`waiting_since`),
    INDEX `leads_follow_up_at_idx`(`follow_up_at`),
    INDEX `leads_email_idx`(`email`),
    INDEX `leads_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_activities` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `lead_id` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('CREATED', 'MESSAGE', 'EDITED', 'NOTE', 'STATUS', 'ASSIGNED', 'REMINDER_SET', 'REMINDER_DONE', 'CONVERTED') NOT NULL,
    `staff_id` BIGINT UNSIGNED NULL,
    `body` VARCHAR(3000) NULL,
    `data` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lead_activities_lead_id_id_idx`(`lead_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_assigned_staff_id_fkey` FOREIGN KEY (`assigned_staff_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_organisation_id_fkey` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_activities` ADD CONSTRAINT `lead_activities_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_activities` ADD CONSTRAINT `lead_activities_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- A lead that nobody could reach is of no use.
ALTER TABLE `leads` ADD CONSTRAINT `leads_contact_check` CHECK (`email` IS NOT NULL OR `phone` IS NOT NULL);

INSERT INTO `settings` (`key`, `value`, `updated_at`) VALUES ('leads', '{"fromNewsletter":false}', CURRENT_TIMESTAMP(3));

-- Messages from the store become leads: one for each email address, with every message in its history.
INSERT INTO `leads` (`public_id`, `source`, `status`, `name`, `email`, `phone`, `product_id`, `assigned_staff_id`, `waiting_since`, `created_at`, `updated_at`)
SELECT UUID(), CONCAT(e.`kind`, '_FORM'), IF(g.`waiting_since` IS NULL, 'CONTACTED', 'NEW'), e.`name`, e.`email`, e.`phone`, e.`product_id`, e.`assigned_staff_id`, g.`waiting_since`, g.`created_at`, CURRENT_TIMESTAMP(3)
FROM `enquiries` e
JOIN (SELECT `email`, MIN(`id`) AS `first_id`, MIN(`created_at`) AS `created_at`, MIN(IF(`answered_at` IS NULL, `created_at`, NULL)) AS `waiting_since` FROM `enquiries` GROUP BY `email`) g ON g.`first_id` = e.`id`;

INSERT INTO `lead_activities` (`lead_id`, `type`, `body`, `data`, `created_at`)
SELECT l.`id`, IF(e.`id` = (SELECT MIN(f.`id`) FROM `enquiries` f WHERE f.`email` = e.`email`), 'CREATED', 'MESSAGE'), e.`message`,
  JSON_OBJECT('source', CONCAT(e.`kind`, '_FORM'), 'name', e.`name`, 'email', e.`email`, 'phone', e.`phone`, 'product', p.`name`), e.`created_at`
FROM `enquiries` e JOIN `leads` l ON l.`email` = e.`email` LEFT JOIN `products` p ON p.`id` = e.`product_id`
ORDER BY e.`id`;

-- DropForeignKey
ALTER TABLE `enquiries` DROP FOREIGN KEY `enquiries_product_id_fkey`;

-- DropForeignKey
ALTER TABLE `enquiries` DROP FOREIGN KEY `enquiries_assigned_staff_id_fkey`;

-- DropTable
DROP TABLE `enquiries`;
