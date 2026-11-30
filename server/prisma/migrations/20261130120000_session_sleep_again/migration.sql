-- The check-in asks how the user slept again, right after energy.

-- AlterTable
ALTER TABLE `TrainingSession`
    ADD COLUMN `sleep` TINYINT NULL,
    ADD COLUMN `sleepReason` VARCHAR(500) NULL;

ALTER TABLE `TrainingSession`
    ADD CONSTRAINT `TrainingSession_sleep_check` CHECK (`sleep` IS NULL OR `sleep` BETWEEN 1 AND 5);
