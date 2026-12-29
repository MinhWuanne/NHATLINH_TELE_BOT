CREATE TABLE IF NOT EXISTS guest_sessions (
  chat_id BIGINT UNSIGNED PRIMARY KEY,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  operator_id BIGINT NULL,
  live_id BIGINT UNSIGNED NULL,
  live_until DATETIME NULL,
  login_until DATETIME NULL,
  delivery_state ENUM('NONE','SENDING','SENT','FAILED') NOT NULL DEFAULT 'NONE',
  delivery_at DATETIME NULL,
  KEY idx_guest_started(started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS guest_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  chat_id BIGINT UNSIGNED NOT NULL,
  operator_id BIGINT NULL,
  telegram_message_id BIGINT NULL,
  telegram_file_id VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NULL,
  body TEXT NOT NULL,
  delivery ENUM('RECEIVED','SENDING','SENT','UNKNOWN') NOT NULL DEFAULT 'RECEIVED',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_guest_incoming(chat_id,telegram_message_id),
  KEY idx_guest_history(chat_id,id),
  KEY idx_guest_age(created_at),
  FOREIGN KEY(chat_id) REFERENCES guest_sessions(chat_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO guest_sessions(chat_id,started_at)
SELECT r.telegram_user_id,r.updated_at FROM member_access_requests r
LEFT JOIN guest_sessions g ON g.chat_id=r.telegram_user_id
WHERE r.status IN ('PENDING','APPROVED') AND g.chat_id IS NULL
ON DUPLICATE KEY UPDATE chat_id=guest_sessions.chat_id;
