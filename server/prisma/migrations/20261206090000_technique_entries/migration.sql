-- Technique reps counted outside a check-in, from the techniques overview.

-- CreateTable
CREATE TABLE `TechniqueEntry` (
    `id` CHAR(36) NOT NULL,
    `techniqueId` CHAR(36) NOT NULL,
    `date` DATE NOT NULL,
    `reps` SMALLINT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TechniqueEntry_techniqueId_date_idx`(`techniqueId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TechniqueEntry` ADD CONSTRAINT `TechniqueEntry_techniqueId_fkey` FOREIGN KEY (`techniqueId`) REFERENCES `Technique`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `TechniqueEntry`
    ADD CONSTRAINT `TechniqueEntry_reps_check` CHECK (`reps` BETWEEN -1000 AND 1000 AND `reps` <> 0);
