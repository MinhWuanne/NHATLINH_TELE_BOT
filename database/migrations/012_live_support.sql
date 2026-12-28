-- One replaceable activity snapshot per member. No raw searches or bot transcripts.
CREATE TABLE IF NOT EXISTS support_sessions (
  account_id BIGINT UNSIGNED PRIMARY KEY,
  chat_id BIGINT UNSIGNED NOT NULL,
  activity ENUM('HOME','BROWSE','SEARCH','PRODUCT','SUPPORT') NOT NULL DEFAULT 'HOME',
  activity_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  product_id BIGINT UNSIGNED NULL,
  product_at DATETIME NULL,
  operator_id BIGINT NULL,
  live_id BIGINT UNSIGNED NULL,
  live_until DATETIME NULL,
  KEY idx_support_activity(activity_at),
  FOREIGN KEY(account_id) REFERENCES member_accounts(id) ON DELETE CASCADE,
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
