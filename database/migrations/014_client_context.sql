-- Explicit UI choice survives logout, source handover and Telegram locale changes.
CREATE TABLE IF NOT EXISTS client_languages (
  telegram_id BIGINT UNSIGNED PRIMARY KEY,
  lang ENUM('vi','en') NOT NULL
) ENGINE=InnoDB;

-- Short-lived search context. Keep IDs instead of duplicating product names and descriptions.
CREATE TABLE IF NOT EXISTS support_lookups (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  chat_id BIGINT UNSIGNED NOT NULL,
  update_id BIGINT NOT NULL,
  query_text VARCHAR(500) NULL,
  result_count INT UNSIGNED NULL,
  shown_ids JSON NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_lookup_update (account_id,update_id),
  KEY idx_lookup_recent (account_id,chat_id,id),
  KEY idx_lookup_created (created_at),
  FOREIGN KEY(account_id) REFERENCES support_sessions(account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
