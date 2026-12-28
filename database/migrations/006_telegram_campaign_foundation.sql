-- 006: Telegram groups, opted-in private contacts, and scheduled campaigns
-- MySQL 8.0+ / MariaDB 10.11+
-- Safe additive migration: does not alter or delete existing catalogue/auth data.

CREATE TABLE IF NOT EXISTS telegram_groups (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  telegram_chat_id BIGINT NOT NULL,
  chat_type ENUM('group','supergroup') NOT NULL,
  title VARCHAR(255) NOT NULL,
  username VARCHAR(100) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  added_by_telegram_id BIGINT NULL,
  joined_at DATETIME NULL,
  left_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_telegram_groups_chat(telegram_chat_id),
  KEY idx_telegram_groups_active(is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS telegram_group_settings (
  group_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  welcome_enabled TINYINT(1) NOT NULL DEFAULT 1,
  welcome_message VARCHAR(1000) NOT NULL DEFAULT 'Chào mừng bạn đã tham gia nhóm!',
  announcements_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_by_telegram_id BIGINT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_group_settings_group FOREIGN KEY(group_id)
    REFERENCES telegram_groups(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A private contact is eligible only after the user starts the bot and explicitly opts in.
CREATE TABLE IF NOT EXISTS telegram_contacts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  telegram_user_id BIGINT UNSIGNED NOT NULL,
  username VARCHAR(100) NULL,
  first_name VARCHAR(160) NULL,
  last_name VARCHAR(160) NULL,
  is_blocked TINYINT(1) NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_telegram_contacts_user(telegram_user_id),
  KEY idx_telegram_contacts_blocked(is_blocked)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS telegram_contact_consents (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contact_id BIGINT UNSIGNED NOT NULL,
  purpose ENUM('MARKETING') NOT NULL DEFAULT 'MARKETING',
  consented_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  consent_source VARCHAR(80) NOT NULL DEFAULT 'member_bot',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_contact_consent_active(contact_id,purpose,revoked_at),
  CONSTRAINT fk_contact_consent_contact FOREIGN KEY(contact_id)
    REFERENCES telegram_contacts(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_templates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  message_text TEXT NOT NULL,
  parse_mode ENUM('HTML','MarkdownV2') NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_telegram_id BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_message_templates_active(is_active,name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_campaigns (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  message_text TEXT NOT NULL,
  parse_mode ENUM('HTML','MarkdownV2') NULL,
  schedule_type ENUM('INTERVAL','FIXED_DATES') NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  send_time TIME NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  interval_days SMALLINT UNSIGNED NULL,
  status ENUM('DRAFT','SCHEDULED','RUNNING','PAUSED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  created_by_telegram_id BIGINT NOT NULL,
  activated_at DATETIME NULL,
  completed_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_campaign_status(status,start_date,end_date),
  CONSTRAINT chk_campaign_date_range CHECK(end_date >= start_date),
  CONSTRAINT chk_campaign_interval CHECK(
    (schedule_type='INTERVAL' AND interval_days IS NOT NULL AND interval_days >= 1)
    OR (schedule_type='FIXED_DATES' AND interval_days IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_campaign_fixed_dates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  campaign_id BIGINT UNSIGNED NOT NULL,
  send_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_campaign_fixed_date(campaign_id,send_date),
  CONSTRAINT fk_campaign_fixed_dates_campaign FOREIGN KEY(campaign_id)
    REFERENCES message_campaigns(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Recipient snapshot: only active groups and private contacts with current MARKETING consent
-- may be inserted by the campaign service.
CREATE TABLE IF NOT EXISTS message_campaign_recipients (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  campaign_id BIGINT UNSIGNED NOT NULL,
  target_type ENUM('GROUP','PRIVATE') NOT NULL,
  group_id BIGINT UNSIGNED NULL,
  contact_id BIGINT UNSIGNED NULL,
  telegram_chat_id BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_campaign_recipient_chat(campaign_id,target_type,telegram_chat_id),
  KEY idx_campaign_recipient_group(group_id),
  KEY idx_campaign_recipient_contact(contact_id),
  CONSTRAINT chk_campaign_recipient_target CHECK(
    (target_type='GROUP' AND group_id IS NOT NULL AND contact_id IS NULL)
    OR (target_type='PRIVATE' AND contact_id IS NOT NULL AND group_id IS NULL)
  ),
  CONSTRAINT fk_campaign_recipient_campaign FOREIGN KEY(campaign_id)
    REFERENCES message_campaigns(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_campaign_recipient_group FOREIGN KEY(group_id)
    REFERENCES telegram_groups(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_campaign_recipient_contact FOREIGN KEY(contact_id)
    REFERENCES telegram_contacts(id) ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row represents one exact planned occurrence. MISSED is terminal and never re-queued.
CREATE TABLE IF NOT EXISTS message_campaign_schedules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  campaign_id BIGINT UNSIGNED NOT NULL,
  scheduled_at DATETIME NOT NULL,
  status ENUM('PENDING','PROCESSING','COMPLETED','MISSED','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  missed_at DATETIME NULL,
  missed_reason VARCHAR(255) NULL,
  claimed_at DATETIME NULL,
  worker_id VARCHAR(100) NULL,
  attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_campaign_schedule_occurrence(campaign_id,scheduled_at),
  KEY idx_schedule_due(status,scheduled_at),
  CONSTRAINT fk_campaign_schedule_campaign FOREIGN KEY(campaign_id)
    REFERENCES message_campaigns(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Per-recipient delivery idempotency: a schedule occurrence can target each snapshot recipient once.
CREATE TABLE IF NOT EXISTS message_delivery_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  schedule_id BIGINT UNSIGNED NOT NULL,
  campaign_recipient_id BIGINT UNSIGNED NOT NULL,
  status ENUM('PENDING','SENDING','SENT','FAILED','SKIPPED') NOT NULL DEFAULT 'PENDING',
  telegram_message_id BIGINT NULL,
  attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  sent_at DATETIME NULL,
  next_retry_at DATETIME NULL,
  last_error TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_delivery_schedule_recipient(schedule_id,campaign_recipient_id),
  KEY idx_delivery_retry(status,next_retry_at),
  CONSTRAINT fk_delivery_schedule FOREIGN KEY(schedule_id)
    REFERENCES message_campaign_schedules(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_delivery_recipient FOREIGN KEY(campaign_recipient_id)
    REFERENCES message_campaign_recipients(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_campaign_audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  campaign_id BIGINT UNSIGNED NOT NULL,
  admin_telegram_id BIGINT NOT NULL,
  action VARCHAR(60) NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_campaign_audit(campaign_id,created_at),
  CONSTRAINT fk_campaign_audit_campaign FOREIGN KEY(campaign_id)
    REFERENCES message_campaigns(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
