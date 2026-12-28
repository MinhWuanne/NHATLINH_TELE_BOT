-- Optional attachment, one compressed JPEG per campaign regardless of recipient count.
CREATE TABLE IF NOT EXISTS campaign_photos (
  campaign_id BIGINT UNSIGNED PRIMARY KEY,
  jpeg MEDIUMBLOB NOT NULL,
  telegram_file_id VARCHAR(512) NULL,
  CONSTRAINT fk_campaign_photo FOREIGN KEY (campaign_id)
    REFERENCES message_campaigns(id) ON DELETE CASCADE
) ENGINE=InnoDB;
