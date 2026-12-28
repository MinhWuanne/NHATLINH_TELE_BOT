-- Keep Telegram references only. Message retention also removes the reference.
CREATE TABLE IF NOT EXISTS support_photos (
  message_id BIGINT UNSIGNED PRIMARY KEY,
  telegram_file_id VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  FOREIGN KEY(message_id) REFERENCES support_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Existing campaigns keep their original picture in slot 1.
SET @album_ddl = IF(EXISTS(
  SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
    AND TABLE_NAME='campaign_photos' AND COLUMN_NAME='slot'
), 'SELECT 1', 'ALTER TABLE campaign_photos ADD COLUMN slot TINYINT UNSIGNED NOT NULL DEFAULT 1, DROP PRIMARY KEY, ADD PRIMARY KEY(campaign_id,slot)');
PREPARE album_upgrade FROM @album_ddl;
EXECUTE album_upgrade;
DEALLOCATE PREPARE album_upgrade;
