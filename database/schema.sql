-- MySQL 8.0+ / MariaDB 10.11+ | NhatLinh product catalogue and inventory
-- Product data is imported from the workbook's master sheet; category sheets enrich specs only.
CREATE DATABASE IF NOT EXISTS nhatlinh_tele_bot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE nhatlinh_tele_bot;

CREATE TABLE IF NOT EXISTS categories (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, parent_id BIGINT UNSIGNED NULL,
 code VARCHAR(80) NULL, name VARCHAR(180) NOT NULL, description TEXT NULL,
 sort_order INT NOT NULL DEFAULT 0, is_active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_categories_code(code), KEY idx_categories_parent_active(parent_id,is_active,sort_order),
 CONSTRAINT fk_categories_parent FOREIGN KEY(parent_id) REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS brands (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL,
 normalized_name VARCHAR(140) NOT NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_brands_normalized_name(normalized_name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, category_id BIGINT UNSIGNED NOT NULL,
 brand_id BIGINT UNSIGNED NULL, sku VARCHAR(120) NULL, name VARCHAR(500) NOT NULL,
 model VARCHAR(220) NULL, short_description VARCHAR(1000) NULL, description MEDIUMTEXT NULL,
 warranty VARCHAR(120) NULL, condition_status VARCHAR(80) NULL, origin VARCHAR(160) NULL,
 source_note TEXT NULL, search_text MEDIUMTEXT NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
 source_key VARCHAR(190) NULL, show_specs TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_products_source_key(source_key), KEY idx_products_sku(sku),
 KEY idx_products_category_active(category_id,is_active,name), KEY idx_products_brand_active(brand_id,is_active),
 KEY idx_products_name(name(191)),
 CONSTRAINT fk_products_category FOREIGN KEY(category_id) REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 CONSTRAINT fk_products_brand FOREIGN KEY(brand_id) REFERENCES brands(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_identifiers (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, product_id BIGINT UNSIGNED NOT NULL,
 identifier_type ENUM('SKU','MODEL','ALTERNATE','BARCODE','OTHER') NOT NULL DEFAULT 'OTHER',
 identifier_value VARCHAR(220) NOT NULL, normalized_value VARCHAR(220) NOT NULL,
 is_primary TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_identifier_product_normalized(product_id,normalized_value),
 KEY idx_identifier_normalized(normalized_value), KEY idx_identifier_product(product_id),
 CONSTRAINT fk_identifier_product FOREIGN KEY(product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attributes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, code VARCHAR(100) NOT NULL,
 name VARCHAR(160) NOT NULL, data_type ENUM('TEXT','NUMBER','BOOLEAN','DATE') NOT NULL DEFAULT 'TEXT',
 unit VARCHAR(40) NULL, is_filterable TINYINT(1) NOT NULL DEFAULT 1, sort_order INT NOT NULL DEFAULT 0,
 UNIQUE KEY uq_attributes_code(code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS category_attributes (
 category_id BIGINT UNSIGNED NOT NULL, attribute_id BIGINT UNSIGNED NOT NULL,
 is_required TINYINT(1) NOT NULL DEFAULT 0, sort_order INT NOT NULL DEFAULT 0,
 PRIMARY KEY(category_id,attribute_id),
 CONSTRAINT fk_cat_attr_category FOREIGN KEY(category_id) REFERENCES categories(id) ON UPDATE CASCADE ON DELETE CASCADE,
 CONSTRAINT fk_cat_attr_attribute FOREIGN KEY(attribute_id) REFERENCES attributes(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_attribute_values (
 product_id BIGINT UNSIGNED NOT NULL, attribute_id BIGINT UNSIGNED NOT NULL,
 value_text TEXT NULL, value_number DECIMAL(18,4) NULL, value_boolean TINYINT(1) NULL, value_date DATE NULL,
 PRIMARY KEY(product_id,attribute_id), KEY idx_pav_attribute_text(attribute_id,value_text(100)),
 KEY idx_pav_attribute_number(attribute_id,value_number),
 CONSTRAINT fk_pav_product FOREIGN KEY(product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE CASCADE,
 CONSTRAINT fk_pav_attribute FOREIGN KEY(attribute_id) REFERENCES attributes(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS warehouses (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, code VARCHAR(50) NOT NULL,
 name VARCHAR(160) NOT NULL, address VARCHAR(500) NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_warehouses_code(code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_balances (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, product_id BIGINT UNSIGNED NOT NULL,
 warehouse_id BIGINT UNSIGNED NOT NULL, quantity_on_hand INT UNSIGNED NOT NULL DEFAULT 0,
 quantity_reserved INT UNSIGNED NOT NULL DEFAULT 0, is_initialized TINYINT(1) NOT NULL DEFAULT 0,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_inventory_product_warehouse(product_id,warehouse_id), KEY idx_inventory_warehouse(warehouse_id),
 CONSTRAINT fk_inventory_product FOREIGN KEY(product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 CONSTRAINT fk_inventory_warehouse FOREIGN KEY(warehouse_id) REFERENCES warehouses(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 CONSTRAINT chk_inventory_reserved CHECK(quantity_reserved <= quantity_on_hand)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_movements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, product_id BIGINT UNSIGNED NOT NULL,
 warehouse_id BIGINT UNSIGNED NOT NULL, admin_telegram_id BIGINT NULL,
 movement_type ENUM('INITIALIZE','IN','OUT','ADJUST','IMPORT') NOT NULL,
 quantity_delta INT NOT NULL, quantity_before INT UNSIGNED NULL, quantity_after INT UNSIGNED NOT NULL,
 note VARCHAR(1000) NULL, reference_code VARCHAR(120) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY idx_movements_product_date(product_id,created_at), KEY idx_movements_warehouse_date(warehouse_id,created_at),
 CONSTRAINT fk_movement_product FOREIGN KEY(product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 CONSTRAINT fk_movement_warehouse FOREIGN KEY(warehouse_id) REFERENCES warehouses(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bot_users (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, telegram_id BIGINT NOT NULL,
 username VARCHAR(100) NULL, first_name VARCHAR(160) NULL, last_name VARCHAR(160) NULL,
 language_code VARCHAR(12) NULL, is_blocked TINYINT(1) NOT NULL DEFAULT 0,
 first_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_bot_users_telegram(telegram_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_accounts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 username VARCHAR(100) NOT NULL,
 password_salt CHAR(32) NOT NULL,
 password_hash CHAR(128) NOT NULL,
 allowed_telegram_username VARCHAR(100) NULL,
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
 KEY idx_member_accounts_active(is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_access_requests (
 telegram_user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 telegram_username VARCHAR(100) NULL, first_name VARCHAR(160) NULL, last_name VARCHAR(160) NULL,
 status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
 processed_by BIGINT NULL, processed_at TIMESTAMP NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 KEY idx_member_access_status_created(status,created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_account_sessions (
 account_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 telegram_user_id BIGINT UNSIGNED NOT NULL,
 authenticated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 revoked_at TIMESTAMP NULL,
 CONSTRAINT fk_member_session_account FOREIGN KEY(account_id) REFERENCES member_accounts(id) ON UPDATE CASCADE ON DELETE CASCADE,
 KEY idx_member_session_telegram(telegram_user_id,revoked_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_account_access_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 telegram_user_id BIGINT UNSIGNED NOT NULL,
 event_type ENUM('LOGIN','LOGOUT') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY idx_member_access_account_date(account_id,created_at),
 CONSTRAINT fk_member_access_log_account FOREIGN KEY(account_id) REFERENCES member_accounts(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_favorites (
 bot_user_id BIGINT UNSIGNED NOT NULL, product_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(bot_user_id,product_id),
 CONSTRAINT fk_favorite_user FOREIGN KEY(bot_user_id) REFERENCES bot_users(id) ON UPDATE CASCADE ON DELETE CASCADE,
 CONSTRAINT fk_favorite_product FOREIGN KEY(product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS search_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, bot_user_id BIGINT UNSIGNED NULL,
 query_text VARCHAR(500) NOT NULL, result_count INT UNSIGNED NOT NULL DEFAULT 0,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, KEY idx_search_logs_date(created_at),
 CONSTRAINT fk_search_log_user FOREIGN KEY(bot_user_id) REFERENCES bot_users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, admin_telegram_id BIGINT NOT NULL,
 action VARCHAR(100) NOT NULL, entity_type VARCHAR(80) NOT NULL, entity_id BIGINT UNSIGNED NULL,
 old_data JSON NULL, new_data JSON NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY idx_audit_admin_date(admin_telegram_id,created_at), KEY idx_audit_entity(entity_type,entity_id)
) ENGINE=InnoDB;

INSERT INTO warehouses(code,name) VALUES('MAIN','Kho chính')
ON DUPLICATE KEY UPDATE name=VALUES(name);

CREATE TABLE IF NOT EXISTS contact_settings (
 id TINYINT UNSIGNED PRIMARY KEY, contact_name VARCHAR(160) NOT NULL,
 phone VARCHAR(80) NOT NULL, email VARCHAR(190) NULL, note VARCHAR(500) NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;


-- Telegram groups and scheduled campaign foundation (migration 006).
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
CREATE TABLE IF NOT EXISTS catalog_bridge (
 product_id BIGINT UNSIGNED NOT NULL,
 warehouse_id BIGINT UNSIGNED NOT NULL,
 misa_id VARCHAR(160) NULL,
 vat_name VARCHAR(500) NULL,
 source_type ENUM('SHEET','MISA') NOT NULL,
 observed_at DATETIME(3) NOT NULL,
 PRIMARY KEY(product_id,warehouse_id),
 UNIQUE KEY uniq_item(warehouse_id,misa_id),
 FOREIGN KEY(product_id) REFERENCES products(id),
 FOREIGN KEY(warehouse_id) REFERENCES warehouses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bot_control (
  id TINYINT UNSIGNED PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  changed_by BIGINT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT IGNORE INTO bot_control(id,enabled) VALUES(1,0);

-- Apply after 008 with previous workers stopped. Preserves bot_control.enabled.
CREATE TABLE IF NOT EXISTS web_operators (
 id BIGINT PRIMARY KEY,
 role ENUM('OWNER','MANAGER','STAFF') NOT NULL,
 active BOOLEAN NOT NULL DEFAULT 1,
 password_hash VARCHAR(180) NOT NULL,
 pair_hash CHAR(64), pair_until DATETIME,
 revision INT UNSIGNED NOT NULL DEFAULT 1
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS web_devices (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 operator_id BIGINT NOT NULL,
 secret_hash CHAR(64) UNIQUE NOT NULL,
 label VARCHAR(90) NOT NULL,
 expires DATETIME NOT NULL,
 FOREIGN KEY(operator_id) REFERENCES web_operators(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS web_sessions (
 token_hash CHAR(64) PRIMARY KEY,
 operator_id BIGINT NOT NULL,
 device_id BIGINT UNSIGNED,
 expires DATETIME NOT NULL,
 FOREIGN KEY(operator_id) REFERENCES web_operators(id),
 FOREIGN KEY(device_id) REFERENCES web_devices(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS web_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor BIGINT NULL, action VARCHAR(48) NOT NULL, detail VARCHAR(200) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS bot_sources (
 name VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 instance CHAR(36) NOT NULL, status VARCHAR(24) NOT NULL,
 bot_pair VARCHAR(80) NOT NULL, seen DATETIME(3) NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS bot_route (
 id TINYINT PRIMARY KEY, selected VARCHAR(48) NOT NULL,
 bot_pair VARCHAR(80) NOT NULL DEFAULT '',
 holder CHAR(36), holder_name VARCHAR(48), valid_until DATETIME(3),
 generation BIGINT UNSIGNED NOT NULL DEFAULT 1
) ENGINE=InnoDB;
INSERT IGNORE INTO bot_route(id,selected) VALUES(1,'personal');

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

-- Each campaign keeps its compressed pictures once, in display order.
CREATE TABLE IF NOT EXISTS campaign_photos (
  campaign_id BIGINT UNSIGNED NOT NULL,
  slot TINYINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY(campaign_id,slot),
  jpeg MEDIUMBLOB NOT NULL,
  telegram_file_id VARCHAR(512) NULL,
  CONSTRAINT fk_campaign_photo FOREIGN KEY (campaign_id)
    REFERENCES message_campaigns(id) ON DELETE CASCADE
) ENGINE=InnoDB;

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

-- Keep Telegram references only. Message retention also removes the reference.
CREATE TABLE IF NOT EXISTS support_photos (
  message_id BIGINT UNSIGNED PRIMARY KEY,
  telegram_file_id VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  FOREIGN KEY(message_id) REFERENCES support_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB;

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
