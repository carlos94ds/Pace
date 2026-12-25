-- Which version of the privacy policy the user agreed to, and when (GDPR art. 7: proof of consent).
-- Existing accounts stay NULL and are asked once, the next time they open the app.
ALTER TABLE `User` ADD COLUMN `consentVersion` VARCHAR(20) NULL,
    ADD COLUMN `consentAt` DATETIME(3) NULL;
