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
