-- New accounts can't be found by name until they choose to (GDPR art. 25: private by default).
-- Existing accounts keep their own setting.
ALTER TABLE `PrivacySettings` MODIFY `discoverable` BOOLEAN NOT NULL DEFAULT false;
