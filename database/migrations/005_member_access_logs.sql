CREATE TABLE IF NOT EXISTS member_account_access_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 telegram_user_id BIGINT UNSIGNED NOT NULL,
 event_type ENUM('LOGIN','LOGOUT') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY idx_member_access_account_date(account_id,created_at),
 CONSTRAINT fk_member_access_log_account FOREIGN KEY(account_id) REFERENCES member_accounts(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;
