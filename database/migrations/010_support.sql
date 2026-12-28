CREATE TABLE IF NOT EXISTS support_messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 chat_id BIGINT UNSIGNED NOT NULL,
 operator_id BIGINT NULL,
 telegram_message_id BIGINT NULL,
 body TEXT NOT NULL,
 delivery ENUM('RECEIVED','SENDING','SENT','UNKNOWN') NOT NULL DEFAULT 'RECEIVED',
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_support_message(chat_id,telegram_message_id),
 KEY idx_support_thread(account_id,chat_id,id),
 FOREIGN KEY(account_id) REFERENCES member_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
