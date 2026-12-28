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
