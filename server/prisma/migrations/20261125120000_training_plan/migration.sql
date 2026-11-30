-- Training plan: weekly schedule, technique to-do lists per sport, missed trainings with a
-- reason, competitions, weight cut, and monthly and yearly reports.

-- AlterTable
ALTER TABLE `UserProfile` ADD COLUMN `onboardedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `TrainingSession` ADD COLUMN `injuryContinued` BOOLEAN NULL,
    ADD COLUMN `slotId` CHAR(36) NULL;

-- CreateTable
CREATE TABLE `ScheduleSlot` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `weekday` TINYINT NOT NULL,
    `startMinute` SMALLINT NOT NULL,
    `endMinute` SMALLINT NOT NULL,
    `sportId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ScheduleSlot_userId_weekday_idx`(`userId`, `weekday`),
    INDEX `ScheduleSlot_sportId_idx`(`sportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Technique` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `sportId` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `target` SMALLINT NULL,
    `position` SMALLINT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `archivedAt` DATETIME(3) NULL,

    INDEX `Technique_userId_sportId_idx`(`userId`, `sportId`),
    INDEX `Technique_sportId_idx`(`sportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SessionTechnique` (
    `sessionId` CHAR(36) NOT NULL,
    `techniqueId` CHAR(36) NOT NULL,
    `reps` SMALLINT NOT NULL,

    INDEX `SessionTechnique_techniqueId_idx`(`techniqueId`),
    PRIMARY KEY (`sessionId`, `techniqueId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MissedTraining` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `slotId` CHAR(36) NULL,
    `sportId` CHAR(36) NOT NULL,
    `date` DATE NOT NULL,
    `reason` ENUM('SICK', 'OVERSLEPT', 'INJURY', 'OTHER') NOT NULL,
    `note` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MissedTraining_slotId_idx`(`slotId`),
    INDEX `MissedTraining_sportId_idx`(`sportId`),
    UNIQUE INDEX `MissedTraining_userId_date_slotId_key`(`userId`, `date`, `slotId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Competition` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `date` DATE NOT NULL,
    `sportId` CHAR(36) NULL,
    `kind` VARCHAR(100) NULL,
    `weightClassKg` DECIMAL(5, 2) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Competition_userId_date_idx`(`userId`, `date`),
    INDEX `Competition_sportId_idx`(`sportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WeightCut` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `startKg` DECIMAL(5, 2) NOT NULL,
    `targetKg` DECIMAL(5, 2) NOT NULL,
    `startedOn` DATE NOT NULL,
    `deadline` DATE NOT NULL,
    `competitionId` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,

    INDEX `WeightCut_userId_endedAt_idx`(`userId`, `endedAt`),
    INDEX `WeightCut_competitionId_idx`(`competitionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PeriodReport` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `period` ENUM('MONTH', 'YEAR') NOT NULL,
    `periodStart` DATE NOT NULL,
    `timezone` VARCHAR(64) NOT NULL,
    `content` JSON NOT NULL,
    `generatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `viewedAt` DATETIME(3) NULL,

    UNIQUE INDEX `PeriodReport_userId_period_periodStart_key`(`userId`, `period`, `periodStart`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `TrainingSession_slotId_idx` ON `TrainingSession`(`slotId`);

-- AddForeignKey
ALTER TABLE `TrainingSession` ADD CONSTRAINT `TrainingSession_slotId_fkey` FOREIGN KEY (`slotId`) REFERENCES `ScheduleSlot`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ScheduleSlot` ADD CONSTRAINT `ScheduleSlot_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ScheduleSlot` ADD CONSTRAINT `ScheduleSlot_sportId_fkey` FOREIGN KEY (`sportId`) REFERENCES `Sport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Technique` ADD CONSTRAINT `Technique_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Technique` ADD CONSTRAINT `Technique_sportId_fkey` FOREIGN KEY (`sportId`) REFERENCES `Sport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SessionTechnique` ADD CONSTRAINT `SessionTechnique_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `TrainingSession`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SessionTechnique` ADD CONSTRAINT `SessionTechnique_techniqueId_fkey` FOREIGN KEY (`techniqueId`) REFERENCES `Technique`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MissedTraining` ADD CONSTRAINT `MissedTraining_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MissedTraining` ADD CONSTRAINT `MissedTraining_slotId_fkey` FOREIGN KEY (`slotId`) REFERENCES `ScheduleSlot`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MissedTraining` ADD CONSTRAINT `MissedTraining_sportId_fkey` FOREIGN KEY (`sportId`) REFERENCES `Sport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Competition` ADD CONSTRAINT `Competition_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Competition` ADD CONSTRAINT `Competition_sportId_fkey` FOREIGN KEY (`sportId`) REFERENCES `Sport`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WeightCut` ADD CONSTRAINT `WeightCut_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WeightCut` ADD CONSTRAINT `WeightCut_competitionId_fkey` FOREIGN KEY (`competitionId`) REFERENCES `Competition`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PeriodReport` ADD CONSTRAINT `PeriodReport_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Checks the schema can't express.
ALTER TABLE `ScheduleSlot`
    ADD CONSTRAINT `ScheduleSlot_weekday_check` CHECK (`weekday` BETWEEN 1 AND 7),
    ADD CONSTRAINT `ScheduleSlot_time_check` CHECK (`startMinute` >= 0 AND `startMinute` < `endMinute` AND `endMinute` <= 1440);
ALTER TABLE `Technique`
    ADD CONSTRAINT `Technique_target_check` CHECK (`target` IS NULL OR `target` BETWEEN 1 AND 1000);
ALTER TABLE `SessionTechnique`
    ADD CONSTRAINT `SessionTechnique_reps_check` CHECK (`reps` BETWEEN 1 AND 1000);

-- Existing accounts already set up their profile; only new accounts get the guided setup.
UPDATE `UserProfile` SET `onboardedAt` = CURRENT_TIMESTAMP(3);
