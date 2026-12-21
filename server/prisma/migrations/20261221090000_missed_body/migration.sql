-- How the body feels is asked after the day's last training, also when that one was missed.

-- AlterTable
ALTER TABLE `MissedTraining` ADD COLUMN `body` TINYINT NULL,
    ADD COLUMN `bodyReason` VARCHAR(500) NULL,
    ADD CONSTRAINT `MissedTraining_body_check` CHECK (`body` IS NULL OR `body` BETWEEN 1 AND 5);
