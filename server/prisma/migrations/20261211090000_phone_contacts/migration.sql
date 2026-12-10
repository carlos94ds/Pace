-- Optional phone number per account, and contacts (as hashes) to suggest people you know.

-- AlterTable
ALTER TABLE `User` ADD COLUMN `phone` VARCHAR(20) NULL,
    ADD COLUMN `phoneHash` CHAR(64) NULL;

-- AlterTable
ALTER TABLE `PrivacySettings` ADD COLUMN `findableByPhone` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `PhoneContact` (
    `userId` CHAR(36) NOT NULL,
    `hash` CHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PhoneContact_hash_idx`(`hash`),
    PRIMARY KEY (`userId`, `hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `User_phone_key` ON `User`(`phone`);

-- CreateIndex
CREATE UNIQUE INDEX `User_phoneHash_key` ON `User`(`phoneHash`);

-- AddForeignKey
ALTER TABLE `PhoneContact` ADD CONSTRAINT `PhoneContact_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
