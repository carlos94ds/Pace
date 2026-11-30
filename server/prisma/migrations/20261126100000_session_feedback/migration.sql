-- The check-in is feedback on a training, in the order of the day: on time (and why late),
-- how it went, energy, injuries and how the body feels. Sleep is no longer asked.
-- A missed training can also be missed for lack of motivation.

-- AlterTable
ALTER TABLE `TrainingSession` DROP CHECK `TrainingSession_sleep_check`;
ALTER TABLE `TrainingSession`
    DROP COLUMN `sleep`,
    DROP COLUMN `sleepReason`,
    ADD COLUMN `lateReason` VARCHAR(500) NULL,
    ADD COLUMN `body` TINYINT NULL,
    ADD COLUMN `bodyReason` VARCHAR(500) NULL;

ALTER TABLE `TrainingSession`
    ADD CONSTRAINT `TrainingSession_body_check` CHECK (`body` IS NULL OR `body` BETWEEN 1 AND 5);

-- AlterTable
ALTER TABLE `MissedTraining`
    MODIFY `reason` ENUM('SICK', 'OVERSLEPT', 'INJURY', 'NO_MOTIVATION', 'OTHER') NOT NULL;
