-- Member account authorization. Apply once to an existing database.
CREATE TABLE IF NOT EXISTS member_accounts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(100) NOT NULL,
  password_salt CHAR(32) NOT NULL,
  password_hash CHAR(128) NOT NULL,
  allowed_telegram_username VARCHAR(100) NOT NULL,
  telegram_user_id BIGINT UNSIGNED NULL,
  pending_telegram_user_id BIGINT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_member_accounts_username(username),
  UNIQUE KEY uq_member_accounts_allowed_telegram(allowed_telegram_username),
  UNIQUE KEY uq_member_accounts_telegram(telegram_user_id),
  UNIQUE KEY uq_member_accounts_pending_telegram(pending_telegram_user_id),
  KEY idx_member_accounts_active(is_active, allowed_telegram_username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_account_sessions (
  account_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  telegram_user_id BIGINT UNSIGNED NOT NULL,
  authenticated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP NULL,
  CONSTRAINT fk_member_session_account FOREIGN KEY(account_id) REFERENCES member_accounts(id) ON UPDATE CASCADE ON DELETE CASCADE,
  KEY idx_member_session_telegram(telegram_user_id,revoked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
