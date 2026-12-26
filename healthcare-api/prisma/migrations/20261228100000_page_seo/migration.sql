-- Search engine settings of a page. They belong to a version, so they are published together with the content.
ALTER TABLE `page_versions`
    ADD COLUMN `seo_image_id` BIGINT UNSIGNED NULL,
    ADD COLUMN `canonical` VARCHAR(300) NULL,
    ADD COLUMN `noindex` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `schema_markup` MEDIUMTEXT NULL;

-- AddForeignKey
ALTER TABLE `page_versions` ADD CONSTRAINT `page_versions_seo_image_id_fkey` FOREIGN KEY (`seo_image_id`) REFERENCES `media_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
