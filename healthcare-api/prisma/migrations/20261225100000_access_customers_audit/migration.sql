-- CreateTable
CREATE TABLE `staff_users` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(16) NULL,
    `password_hash` VARCHAR(255) NULL,
    `status` ENUM('INVITED', 'ACTIVE', 'DISABLED') NOT NULL DEFAULT 'INVITED',
    `role_id` BIGINT UNSIGNED NOT NULL,
    `manager_id` BIGINT UNSIGNED NULL,
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `staff_users_public_id_key`(`public_id`),
    UNIQUE INDEX `staff_users_email_key`(`email`),
    INDEX `staff_users_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `roles` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(40) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `scope` ENUM('ALL', 'TEAM', 'OWN') NOT NULL,
    `needs_modules` BOOLEAN NOT NULL,
    `requires_two_factor` BOOLEAN NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `roles_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permissions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(80) NOT NULL,
    `module` VARCHAR(40) NOT NULL,
    `action` VARCHAR(20) NOT NULL,

    UNIQUE INDEX `permissions_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_permissions` (
    `role_id` BIGINT UNSIGNED NOT NULL,
    `permission_id` BIGINT UNSIGNED NOT NULL,

    PRIMARY KEY (`role_id`, `permission_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `staff_module_access` (
    `staff_id` BIGINT UNSIGNED NOT NULL,
    `module` VARCHAR(40) NOT NULL,

    PRIMARY KEY (`staff_id`, `module`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `staff_sessions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `two_factor_at` DATETIME(3) NULL,
    `ip` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,

    UNIQUE INDEX `staff_sessions_public_id_key`(`public_id`),
    UNIQUE INDEX `staff_sessions_token_hash_key`(`token_hash`),
    INDEX `staff_sessions_owner_id_revoked_at_idx`(`owner_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `staff_totp` (
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `secret_encrypted` VARCHAR(255) NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `last_used_step` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`owner_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `staff_recovery_codes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `used_at` DATETIME(3) NULL,

    UNIQUE INDEX `staff_recovery_codes_owner_id_code_hash_key`(`owner_id`, `code_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `staff_tokens` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `purpose` VARCHAR(30) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `target` VARCHAR(254) NULL,
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `staff_tokens_token_hash_idx`(`token_hash`),
    INDEX `staff_tokens_owner_id_purpose_idx`(`owner_id`, `purpose`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(16) NULL,
    `verified_phone` VARCHAR(16) NULL,
    `password_hash` VARCHAR(255) NULL,
    `email_verified_at` DATETIME(3) NULL,
    `status` ENUM('ACTIVE', 'DISABLED', 'ANONYMISED') NOT NULL DEFAULT 'ACTIVE',
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customers_public_id_key`(`public_id`),
    UNIQUE INDEX `customers_email_key`(`email`),
    UNIQUE INDEX `customers_verified_phone_key`(`verified_phone`),
    INDEX `customers_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_addresses` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(16) NOT NULL,
    `line1` VARCHAR(200) NOT NULL,
    `line2` VARCHAR(200) NULL,
    `city` VARCHAR(100) NOT NULL,
    `state_code` CHAR(2) NOT NULL,
    `pincode` CHAR(6) NOT NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_addresses_public_id_key`(`public_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_sessions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `two_factor_at` DATETIME(3) NULL,
    `ip` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,

    UNIQUE INDEX `customer_sessions_public_id_key`(`public_id`),
    UNIQUE INDEX `customer_sessions_token_hash_key`(`token_hash`),
    INDEX `customer_sessions_owner_id_revoked_at_idx`(`owner_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_totp` (
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `secret_encrypted` VARCHAR(255) NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `last_used_step` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`owner_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_recovery_codes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `used_at` DATETIME(3) NULL,

    UNIQUE INDEX `customer_recovery_codes_owner_id_code_hash_key`(`owner_id`, `code_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `verification_tokens` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `owner_id` BIGINT UNSIGNED NOT NULL,
    `purpose` VARCHAR(30) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `target` VARCHAR(254) NULL,
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `verification_tokens_token_hash_idx`(`token_hash`),
    INDEX `verification_tokens_owner_id_purpose_idx`(`owner_id`, `purpose`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `login_throttles` (
    `key_hash` CHAR(64) NOT NULL,
    `failures` INTEGER UNSIGNED NOT NULL,
    `blocked_until` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `login_throttles_updated_at_idx`(`updated_at`),
    PRIMARY KEY (`key_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organisations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `legal_name` VARCHAR(200) NOT NULL,
    `gstin` CHAR(15) NOT NULL,
    `approved_gstin` CHAR(15) NULL,
    `business_type` ENUM('RETAILER', 'PHARMACY', 'DISTRIBUTOR', 'CLINIC_OR_HOSPITAL', 'GYM_OR_FITNESS', 'ONLINE_SELLER', 'OTHER') NOT NULL,
    `contact_name` VARCHAR(120) NOT NULL,
    `contact_phone` VARCHAR(16) NOT NULL,
    `status` ENUM('SUBMITTED', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'SUBMITTED',
    `assigned_staff_id` BIGINT UNSIGNED NULL,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organisations_public_id_key`(`public_id`),
    UNIQUE INDEX `organisations_approved_gstin_key`(`approved_gstin`),
    INDEX `organisations_status_submitted_at_idx`(`status`, `submitted_at`),
    INDEX `organisations_assigned_staff_id_status_idx`(`assigned_staff_id`, `status`),
    INDEX `organisations_gstin_idx`(`gstin`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organisation_members` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `organisation_id` BIGINT UNSIGNED NOT NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `role` ENUM('OWNER', 'BUYER') NOT NULL,
    `status` ENUM('INVITED', 'ACTIVE') NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `organisation_members_public_id_key`(`public_id`),
    INDEX `organisation_members_customer_id_status_idx`(`customer_id`, `status`),
    UNIQUE INDEX `organisation_members_organisation_id_customer_id_key`(`organisation_id`, `customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organisation_documents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `organisation_id` BIGINT UNSIGNED NOT NULL,
    `kind` ENUM('GST_CERTIFICATE', 'BUSINESS_REGISTRATION', 'TRADE_LICENCE', 'OTHER') NOT NULL,
    `file_name` VARCHAR(150) NOT NULL,
    `mime_type` VARCHAR(50) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `storage_key` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `organisation_documents_public_id_key`(`public_id`),
    UNIQUE INDEX `organisation_documents_storage_key_key`(`storage_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organisation_reviews` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `organisation_id` BIGINT UNSIGNED NOT NULL,
    `staff_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('SUBMITTED', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL,
    `note` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `organisation_reviews_organisation_id_created_at_idx`(`organisation_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `purpose` ENUM('TERMS', 'PRIVACY_POLICY', 'MARKETING_EMAIL', 'MARKETING_SMS') NOT NULL,
    `granted` BOOLEAN NOT NULL,
    `version` VARCHAR(20) NOT NULL,
    `source` VARCHAR(40) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `consents_customer_id_purpose_id_idx`(`customer_id`, `purpose`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `data_requests` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) NOT NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('ACCESS', 'CORRECTION', 'DELETION') NOT NULL,
    `details` VARCHAR(1000) NULL,
    `status` ENUM('OPEN', 'COMPLETED', 'REJECTED') NOT NULL DEFAULT 'OPEN',
    `resolution` VARCHAR(1000) NULL,
    `handled_by_id` BIGINT UNSIGNED NULL,
    `due_at` DATETIME(3) NOT NULL,
    `resolved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `data_requests_public_id_key`(`public_id`),
    INDEX `data_requests_status_due_at_idx`(`status`, `due_at`),
    INDEX `data_requests_customer_id_idx`(`customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `actor_type` ENUM('STAFF', 'CUSTOMER', 'ANONYMOUS', 'SYSTEM') NOT NULL,
    `actor_id` CHAR(36) NULL,
    `action` VARCHAR(80) NOT NULL,
    `entity_type` VARCHAR(40) NOT NULL,
    `entity_id` VARCHAR(40) NULL,
    `changes` JSON NULL,
    `request_id` VARCHAR(40) NULL,
    `ip` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entity_type_entity_id_id_idx`(`entity_type`, `entity_id`, `id`),
    INDEX `audit_logs_actor_type_actor_id_id_idx`(`actor_type`, `actor_id`, `id`),
    INDEX `audit_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `staff_users` ADD CONSTRAINT `staff_users_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_users` ADD CONSTRAINT `staff_users_manager_id_fkey` FOREIGN KEY (`manager_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permission_id_fkey` FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_module_access` ADD CONSTRAINT `staff_module_access_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_sessions` ADD CONSTRAINT `staff_sessions_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `staff_users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_totp` ADD CONSTRAINT `staff_totp_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `staff_users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_recovery_codes` ADD CONSTRAINT `staff_recovery_codes_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `staff_users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_tokens` ADD CONSTRAINT `staff_tokens_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `staff_users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_addresses` ADD CONSTRAINT `customer_addresses_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_sessions` ADD CONSTRAINT `customer_sessions_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_totp` ADD CONSTRAINT `customer_totp_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_recovery_codes` ADD CONSTRAINT `customer_recovery_codes_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `verification_tokens` ADD CONSTRAINT `verification_tokens_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organisations` ADD CONSTRAINT `organisations_assigned_staff_id_fkey` FOREIGN KEY (`assigned_staff_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organisation_members` ADD CONSTRAINT `organisation_members_organisation_id_fkey` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organisation_members` ADD CONSTRAINT `organisation_members_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organisation_documents` ADD CONSTRAINT `organisation_documents_organisation_id_fkey` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organisation_reviews` ADD CONSTRAINT `organisation_reviews_organisation_id_fkey` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organisation_reviews` ADD CONSTRAINT `organisation_reviews_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `consents` ADD CONSTRAINT `consents_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `data_requests` ADD CONSTRAINT `data_requests_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `data_requests` ADD CONSTRAINT `data_requests_handled_by_id_fkey` FOREIGN KEY (`handled_by_id`) REFERENCES `staff_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Roles, permissions and the starting matrix. Generated by scripts/print-access-seed.ts.
INSERT INTO `roles` (`key`, `name`, `scope`, `needs_modules`, `requires_two_factor`, `updated_at`) VALUES
  ('superadmin', 'Superadmin', 'ALL', false, true, CURRENT_TIMESTAMP(3)),
  ('admin', 'Admin', 'ALL', false, true, CURRENT_TIMESTAMP(3)),
  ('manager', 'Manager', 'TEAM', true, true, CURRENT_TIMESTAMP(3)),
  ('staff', 'Staff', 'OWN', true, false, CURRENT_TIMESTAMP(3));

INSERT INTO `permissions` (`key`, `module`, `action`) VALUES
  ('dashboard:read', 'dashboard', 'read'),
  ('products:create', 'products', 'create'),
  ('products:read', 'products', 'read'),
  ('products:update', 'products', 'update'),
  ('products:delete', 'products', 'delete'),
  ('products:export', 'products', 'export'),
  ('products:approve', 'products', 'approve'),
  ('compliance:create', 'compliance', 'create'),
  ('compliance:read', 'compliance', 'read'),
  ('compliance:update', 'compliance', 'update'),
  ('compliance:delete', 'compliance', 'delete'),
  ('compliance:export', 'compliance', 'export'),
  ('compliance:approve', 'compliance', 'approve'),
  ('pricing:create', 'pricing', 'create'),
  ('pricing:read', 'pricing', 'read'),
  ('pricing:update', 'pricing', 'update'),
  ('pricing:delete', 'pricing', 'delete'),
  ('pricing:export', 'pricing', 'export'),
  ('pricing:approve', 'pricing', 'approve'),
  ('tax:create', 'tax', 'create'),
  ('tax:read', 'tax', 'read'),
  ('tax:update', 'tax', 'update'),
  ('tax:delete', 'tax', 'delete'),
  ('tax:export', 'tax', 'export'),
  ('stock:create', 'stock', 'create'),
  ('stock:read', 'stock', 'read'),
  ('stock:update', 'stock', 'update'),
  ('stock:export', 'stock', 'export'),
  ('stock:approve', 'stock', 'approve'),
  ('recalls:create', 'recalls', 'create'),
  ('recalls:read', 'recalls', 'read'),
  ('recalls:update', 'recalls', 'update'),
  ('recalls:export', 'recalls', 'export'),
  ('recalls:approve', 'recalls', 'approve'),
  ('orders:create', 'orders', 'create'),
  ('orders:read', 'orders', 'read'),
  ('orders:update', 'orders', 'update'),
  ('orders:export', 'orders', 'export'),
  ('orders:approve', 'orders', 'approve'),
  ('orders:assign', 'orders', 'assign'),
  ('quotes:create', 'quotes', 'create'),
  ('quotes:read', 'quotes', 'read'),
  ('quotes:update', 'quotes', 'update'),
  ('quotes:export', 'quotes', 'export'),
  ('quotes:approve', 'quotes', 'approve'),
  ('quotes:assign', 'quotes', 'assign'),
  ('bank_transfers:read', 'bank_transfers', 'read'),
  ('bank_transfers:update', 'bank_transfers', 'update'),
  ('bank_transfers:approve', 'bank_transfers', 'approve'),
  ('returns:create', 'returns', 'create'),
  ('returns:read', 'returns', 'read'),
  ('returns:update', 'returns', 'update'),
  ('returns:export', 'returns', 'export'),
  ('returns:approve', 'returns', 'approve'),
  ('returns:assign', 'returns', 'assign'),
  ('refunds:create', 'refunds', 'create'),
  ('refunds:read', 'refunds', 'read'),
  ('refunds:export', 'refunds', 'export'),
  ('refunds:approve', 'refunds', 'approve'),
  ('invoices:create', 'invoices', 'create'),
  ('invoices:read', 'invoices', 'read'),
  ('invoices:export', 'invoices', 'export'),
  ('customers:create', 'customers', 'create'),
  ('customers:read', 'customers', 'read'),
  ('customers:update', 'customers', 'update'),
  ('customers:delete', 'customers', 'delete'),
  ('customers:export', 'customers', 'export'),
  ('organisations:create', 'organisations', 'create'),
  ('organisations:read', 'organisations', 'read'),
  ('organisations:update', 'organisations', 'update'),
  ('organisations:delete', 'organisations', 'delete'),
  ('organisations:export', 'organisations', 'export'),
  ('organisations:approve', 'organisations', 'approve'),
  ('organisations:assign', 'organisations', 'assign'),
  ('leads:create', 'leads', 'create'),
  ('leads:read', 'leads', 'read'),
  ('leads:update', 'leads', 'update'),
  ('leads:delete', 'leads', 'delete'),
  ('leads:export', 'leads', 'export'),
  ('leads:approve', 'leads', 'approve'),
  ('leads:assign', 'leads', 'assign'),
  ('complaints:create', 'complaints', 'create'),
  ('complaints:read', 'complaints', 'read'),
  ('complaints:update', 'complaints', 'update'),
  ('complaints:export', 'complaints', 'export'),
  ('complaints:assign', 'complaints', 'assign'),
  ('cms:create', 'cms', 'create'),
  ('cms:read', 'cms', 'read'),
  ('cms:update', 'cms', 'update'),
  ('cms:delete', 'cms', 'delete'),
  ('cms:approve', 'cms', 'approve'),
  ('reviews:read', 'reviews', 'read'),
  ('reviews:update', 'reviews', 'update'),
  ('reviews:delete', 'reviews', 'delete'),
  ('reviews:approve', 'reviews', 'approve'),
  ('reports:read', 'reports', 'read'),
  ('reports:export', 'reports', 'export'),
  ('employees:create', 'employees', 'create'),
  ('employees:read', 'employees', 'read'),
  ('employees:update', 'employees', 'update'),
  ('employees:delete', 'employees', 'delete'),
  ('roles:create', 'roles', 'create'),
  ('roles:read', 'roles', 'read'),
  ('roles:update', 'roles', 'update'),
  ('roles:delete', 'roles', 'delete'),
  ('two_factor:read', 'two_factor', 'read'),
  ('two_factor:update', 'two_factor', 'update'),
  ('notifications:create', 'notifications', 'create'),
  ('notifications:read', 'notifications', 'read'),
  ('notifications:update', 'notifications', 'update'),
  ('notifications:delete', 'notifications', 'delete'),
  ('settings:read', 'settings', 'read'),
  ('settings:update', 'settings', 'update'),
  ('integrations:read', 'integrations', 'read'),
  ('integrations:update', 'integrations', 'update'),
  ('audit:read', 'audit', 'read'),
  ('audit:export', 'audit', 'export');

INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p WHERE r.`key` = 'superadmin' AND p.`key` IN (
  'dashboard:read', 'products:create', 'products:read', 'products:update', 'products:delete', 'products:export', 'products:approve', 'compliance:create', 'compliance:read', 'compliance:update', 'compliance:delete', 'compliance:export', 'compliance:approve', 'pricing:create', 'pricing:read', 'pricing:update', 'pricing:delete', 'pricing:export', 'pricing:approve', 'tax:create', 'tax:read', 'tax:update', 'tax:delete', 'tax:export', 'stock:create', 'stock:read', 'stock:update', 'stock:export', 'stock:approve', 'recalls:create', 'recalls:read', 'recalls:update', 'recalls:export', 'recalls:approve', 'orders:create', 'orders:read', 'orders:update', 'orders:export', 'orders:approve', 'orders:assign', 'quotes:create', 'quotes:read', 'quotes:update', 'quotes:export', 'quotes:approve', 'quotes:assign', 'bank_transfers:read', 'bank_transfers:update', 'bank_transfers:approve', 'returns:create', 'returns:read', 'returns:update', 'returns:export', 'returns:approve', 'returns:assign', 'refunds:create', 'refunds:read', 'refunds:export', 'refunds:approve', 'invoices:create', 'invoices:read', 'invoices:export', 'customers:create', 'customers:read', 'customers:update', 'customers:delete', 'customers:export', 'organisations:create', 'organisations:read', 'organisations:update', 'organisations:delete', 'organisations:export', 'organisations:approve', 'organisations:assign', 'leads:create', 'leads:read', 'leads:update', 'leads:delete', 'leads:export', 'leads:approve', 'leads:assign', 'complaints:create', 'complaints:read', 'complaints:update', 'complaints:export', 'complaints:assign', 'cms:create', 'cms:read', 'cms:update', 'cms:delete', 'cms:approve', 'reviews:read', 'reviews:update', 'reviews:delete', 'reviews:approve', 'reports:read', 'reports:export', 'employees:create', 'employees:read', 'employees:update', 'employees:delete', 'roles:create', 'roles:read', 'roles:update', 'roles:delete', 'two_factor:read', 'two_factor:update', 'notifications:create', 'notifications:read', 'notifications:update', 'notifications:delete', 'settings:read', 'settings:update', 'integrations:read', 'integrations:update', 'audit:read', 'audit:export'
);

INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p WHERE r.`key` = 'admin' AND p.`key` IN (
  'dashboard:read', 'products:create', 'products:read', 'products:update', 'products:delete', 'products:export', 'products:approve', 'compliance:create', 'compliance:read', 'compliance:update', 'compliance:delete', 'compliance:export', 'compliance:approve', 'pricing:create', 'pricing:read', 'pricing:update', 'pricing:delete', 'pricing:export', 'pricing:approve', 'tax:read', 'stock:create', 'stock:read', 'stock:update', 'stock:export', 'stock:approve', 'recalls:create', 'recalls:read', 'recalls:update', 'recalls:export', 'recalls:approve', 'orders:create', 'orders:read', 'orders:update', 'orders:export', 'orders:approve', 'orders:assign', 'quotes:create', 'quotes:read', 'quotes:update', 'quotes:export', 'quotes:approve', 'quotes:assign', 'bank_transfers:read', 'bank_transfers:update', 'bank_transfers:approve', 'returns:create', 'returns:read', 'returns:update', 'returns:export', 'returns:approve', 'returns:assign', 'refunds:create', 'refunds:read', 'refunds:export', 'refunds:approve', 'invoices:create', 'invoices:read', 'invoices:export', 'customers:create', 'customers:read', 'customers:update', 'customers:delete', 'customers:export', 'organisations:create', 'organisations:read', 'organisations:update', 'organisations:delete', 'organisations:export', 'organisations:approve', 'organisations:assign', 'leads:create', 'leads:read', 'leads:update', 'leads:delete', 'leads:export', 'leads:approve', 'leads:assign', 'complaints:create', 'complaints:read', 'complaints:update', 'complaints:export', 'complaints:assign', 'cms:create', 'cms:read', 'cms:update', 'cms:delete', 'cms:approve', 'reviews:read', 'reviews:update', 'reviews:delete', 'reviews:approve', 'reports:read', 'reports:export', 'employees:create', 'employees:read', 'employees:update', 'employees:delete', 'roles:read', 'notifications:create', 'notifications:read', 'notifications:update', 'notifications:delete', 'settings:read', 'settings:update', 'audit:read'
);

INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p WHERE r.`key` = 'manager' AND p.`key` IN (
  'dashboard:read', 'products:create', 'products:read', 'products:update', 'products:export', 'compliance:read', 'pricing:read', 'tax:read', 'stock:create', 'stock:read', 'stock:update', 'stock:export', 'recalls:read', 'orders:create', 'orders:read', 'orders:update', 'orders:export', 'orders:assign', 'quotes:create', 'quotes:read', 'quotes:update', 'quotes:export', 'quotes:approve', 'quotes:assign', 'bank_transfers:read', 'bank_transfers:update', 'returns:create', 'returns:read', 'returns:update', 'returns:export', 'returns:approve', 'returns:assign', 'refunds:create', 'refunds:read', 'refunds:approve', 'invoices:read', 'customers:read', 'customers:update', 'organisations:read', 'organisations:update', 'organisations:approve', 'organisations:assign', 'leads:create', 'leads:read', 'leads:update', 'leads:delete', 'leads:export', 'leads:assign', 'complaints:create', 'complaints:read', 'complaints:update', 'complaints:assign', 'cms:create', 'cms:read', 'cms:update', 'cms:delete', 'cms:approve', 'reviews:read', 'reviews:update', 'reviews:delete', 'reviews:approve', 'reports:read', 'employees:read', 'notifications:read'
);

INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p WHERE r.`key` = 'staff' AND p.`key` IN (
  'dashboard:read', 'products:create', 'products:read', 'products:update', 'compliance:read', 'pricing:read', 'stock:create', 'stock:read', 'stock:update', 'recalls:read', 'orders:read', 'orders:update', 'quotes:create', 'quotes:read', 'quotes:update', 'returns:create', 'returns:read', 'returns:update', 'refunds:create', 'refunds:read', 'invoices:read', 'customers:read', 'organisations:read', 'organisations:update', 'leads:create', 'leads:read', 'leads:update', 'complaints:read', 'complaints:update', 'cms:create', 'cms:read', 'cms:update', 'reviews:read'
);
