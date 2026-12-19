-- Request-based Member authorization. Apply once after migration 003.
ALTER TABLE member_accounts MODIFY allowed_telegram_username VARCHAR(100) NULL;

CREATE TABLE IF NOT EXISTS member_access_requests (
  telegram_user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  telegram_username VARCHAR(100) NULL,
  first_name VARCHAR(160) NULL,
  last_name VARCHAR(160) NULL,
  status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  processed_by BIGINT NULL,
  processed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_member_access_status_created(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
