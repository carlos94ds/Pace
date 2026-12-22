-- How the night went, once a day and also on rest days, with the hours slept.

-- CreateTable
CREATE TABLE `DayLog` (
    `userId` CHAR(36) NOT NULL,
    `date` DATE NOT NULL,
    `sleep` TINYINT NULL,
    `sleepReason` VARCHAR(500) NULL,
    `sleepMinutes` SMALLINT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`userId`, `date`),
    CONSTRAINT `DayLog_sleep_check` CHECK (`sleep` IS NULL OR `sleep` BETWEEN 1 AND 5),
    CONSTRAINT `DayLog_sleepMinutes_check` CHECK (`sleepMinutes` IS NULL OR `sleepMinutes` BETWEEN 0 AND 1440)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `DayLog` ADD CONSTRAINT `DayLog_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE `TrainingSession` ADD COLUMN `sleepMinutes` SMALLINT NULL,
    ADD CONSTRAINT `TrainingSession_sleepMinutes_check` CHECK (`sleepMinutes` IS NULL OR `sleepMinutes` BETWEEN 0 AND 1440);
